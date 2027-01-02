"use client";

import { useCallback, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { canKeepTaskEditor, interruptTaskPanel, onTaskSuspend, taskEditorKey } from "../lib/site-task-suspension.mjs";
import { assignmentKey, siteTaskRange, siteTaskSummary } from "../lib/site-task-pages.mjs";
import { inactiveReasons, validSiteTaskSnapshot } from "../lib/site-task-snapshot.mjs";
import { loadTaskHistory } from "../lib/site-task-history-load.mjs";
import { beginAgentTaskRead, beginSupervisorTaskRead, supervisorTaskTime, watchTaskWindow } from "../lib/site-task-window.mjs";
import {
  confirmTaskCompletion, confirmTaskCreation, confirmTaskRevision,
  reviewTaskCompletion, reviewTaskCreation, reviewTaskRevision
} from "../lib/site-task-review.mjs";
import { overdueTaskChoices, overdueTaskTarget, watchTaskOverdue } from "../lib/site-task-overdue.mjs";
import { taskRevision } from "../lib/site-task-history.mjs";
import { deadlineMinute, formatTaskTime as format, taskDeadline } from "../lib/site-task-deadline.mjs";
import MontrealMinuteField from "./supervision/MontrealMinuteField";
import { requestAgentProgress, requestSiteTasks } from "../lib/site-task-transport.mjs";
import { taskTextState } from "../lib/site-tasks.mjs";
import styles from "./SiteTasks.module.css";

const status = { pending: "À lire", acknowledged: "Consigne lue", completed: "Terminée" };
const actions = {
  create: "Tâche créée",
  revise: "Consigne révisée",
  acknowledge: "Lecture confirmée",
  complete: "Tâche terminée",
};
const primary = "button button-primary button-small";
const secondary = "button button-outline button-small";
const privacy = "N’inscrivez aucun code d’accès, renseignement personnel ou détail confidentiel.";
const period = item => format(item.starts_at) + " – " + format(item.ends_at);

function Deadline({ assignment }) {
  const [atEnd, setAtEnd] = useState(false);
  return <>
    <label className={styles.endChoice}>
      <input type="checkbox" name="atEnd" checked={atEnd} onChange={e => setAtEnd(e.target.checked)} />
      <span>Fixer l’échéance à la fin exacte du quart<br/>{format(assignment.ends_at)}</span>
    </label>
    <div hidden={atEnd}>
      <MontrealMinuteField name="dueAt" label="Échéance" disabled={atEnd} {...deadlineMinute(assignment.due_at)} />
    </div>
  </>;
}

function invalid(field, message) {
  field.setCustomValidity(message);
  field.reportValidity();
  field.setCustomValidity("");
}

function textError(name, { issue, min, max }) {
  if (issue === "short") return `Saisissez au moins ${min} caractères.`;
  if (issue === "long") return `Réduisez le texte à ${max} caractères maximum.`;
  if (issue === "control") return name === "title"
    ? "Gardez le titre sur une ligne, sans tabulation ni caractère de contrôle."
    : "Retirez les tabulations et les caractères de contrôle.";
  return "";
}

// Keep the editable text in its original form when going back from review.
// A one-row textarea also preserves pasted line breaks for correction in titles.
function TaskTextField({ name, label, initial = "", rows, fieldRef, autoFocus, hint }) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  function describe(raw) {
    const { min, max, length, issue } = taskTextState(name, raw);
    return { min, max, length, issue };
  }
  const [state, setState] = useState(() => describe(initial));
  const message = state.issue === "short" && !touched ? "" : textError(name, state);
  return <div className={styles.textField}>
    <label htmlFor={id}>{label}</label>
    <textarea id={id} ref={fieldRef} name={name} rows={rows} autoFocus={autoFocus}
      required={state.min > 0} defaultValue={initial} aria-invalid={message ? true : undefined}
      aria-describedby={[id + "-count", id + "-error", hint].filter(Boolean).join(" ")}
      onInput={event => setState(describe(event.currentTarget.value))}
      onBlur={() => setTouched(true)} onInvalid={() => setTouched(true)} />
    <small id={id + "-count"}>{state.length} / {state.max} caractères
      {state.min > 0 && ` · minimum ${state.min}`} · espaces en début et fin exclus</small>
    <small id={id + "-error"} className={styles.textError} aria-live="polite">{message}</small>
  </div>;
}

function AssignmentOptions({ assignments }) {
  return assignments.map(item => <option key={assignmentKey(item)} value={assignmentKey(item)}>
    {item.site_label} · {item.title} · {item.agent_sub} · {period(item)}
  </option>);
}

function AssignmentFilter({ assignments, scope, disabled, choose }) {
  const [value, setValue] = useState("");
  if (scope) {
    const item = assignments.find(row => assignmentKey(row) === scope);
    return <div className={styles.selection}>
      <div><strong>{item.site_label} · {item.title}</strong>
        <div>{item.agent_sub} · {period(item)}</div>
        <small>Seules les consignes de cette affectation actuelle sont affichées.</small>
      </div>
      <button type="button" className={secondary} disabled={disabled}
        onClick={() => choose(undefined)}>Toutes les affectations</button>
    </div>;
  }
  return <div className={styles.selection}>
    <label>Limiter la liste à une affectation de cette page
      <select value={value} disabled={disabled} onChange={event => setValue(event.target.value)}>
        <option value="">Choisir un site et un quart</option>
        <AssignmentOptions assignments={assignments} />
      </select>
    </label>
    <button type="button" className={secondary} disabled={disabled || !value}
      onClick={() => choose(value)}>Afficher les consignes</button>
  </div>;
}

function CreationSummary({ review }) {
  const { details, change } = review;
  return <dl className={styles.reviewDetails}>
    <dt>Site</dt><dd><bdi>{details.site_label}</bdi></dd>
    <dt>Affectation</dt><dd><bdi>{details.title}</bdi></dd>
    <dt>Agent</dt><dd><bdi>{details.agent_sub}</bdi></dd>
    <dt>Quart à Montréal</dt><dd>{period(details)}</dd>
    <dt>Échéance à Montréal</dt><dd><time dateTime={change.dueAt}>{format(change.dueAt)}</time></dd>
    <dt>Titre de la tâche</dt><dd><bdi>{change.title}</bdi></dd>
    <dt>Consigne</dt><dd><bdi>{change.instructions}</bdi></dd>
  </dl>;
}

function TaskEditor({ assignments, task, busy, save, close, selected = "", setSelected, fixed, now }) {
  const assignment = task || assignments.find(item => assignmentKey(item) === selected);
  const hint = useId();
  const [review, setReview] = useState(null);
  const [warning, setWarning] = useState("");
  const titleInput = useRef(null);
  const reviewHeading = useRef(null);
  const expired = useRef(false);
  if (review && (review.target !== assignment || busy)) setReview(null);
  useLayoutEffect(() => {
    if (review) reviewHeading.current?.focus();
    else if (expired.current) {
      expired.current = false;
      if (!document.hidden) titleInput.current?.form?.elements.namedItem("atEnd")?.focus();
    }
  }, [review]);
  useLayoutEffect(() => {
    if (!review || busy) return;
    const due = Date.parse(review.change.dueAt);
    return watchTaskWindow(() => due - now(), () => {
      review.discard();
      expired.current = true;
      setReview(null);
      setWarning(task
        ? "L’échéance est passée. Choisissez une nouvelle heure et vérifiez de nouveau la révision."
        : "L’échéance est passée. Choisissez une nouvelle heure avant de créer la tâche.");
    });
  }, [review, task, busy, now]);

  function editAgain(message = "") {
    review?.discard();
    flushSync(() => {
      setReview(null);
      setWarning(message);
    });
    titleInput.current?.focus();
  }

  function confirm() {
    if (!review || busy || document.hidden) return;
    const change = task ? confirmTaskRevision(review, task, now()) : confirmTaskCreation(review, assignment, now());
    if (!change) return editAgain(task
      ? "Révision non envoyée. Vérifiez la consigne, son destinataire et l’échéance avant de confirmer."
      : "Vérifiez l’affectation et choisissez une échéance future avant de confirmer.");
    setReview(null);
    save(change);
  }

  function submit(event) {
    event.preventDefault();
    if (!assignment || busy || review || document.hidden) return;
    setWarning("");
    const { title, instructions, dueAt, dueAtOccurrence, atEnd } = event.currentTarget.elements;
    const name = taskTextState("title", title.value);
    const text = taskTextState("instructions", instructions.value);
    if (name.issue) return invalid(title, textError("title", name));
    if (text.issue) return invalid(instructions, textError("instructions", text));
    const fields = atEnd.checked ? { atEnd: true } : { dueAt: dueAt.value, dueAtOccurrence: dueAtOccurrence?.value };
    const current = now();
    const due = taskDeadline(fields, assignment, current);
    if (!due) {
      return invalid(atEnd.checked ? atEnd : dueAtOccurrence || dueAt,
        "Choisissez une échéance future dans le quart, en vérifiant l’occurrence de l’heure de Montréal.");
    }
    const target = task
      ? { action: "revise", taskId: task.id, version: task.version, expectedStatus: task.status }
      : { action: "create", assignmentId: assignment.id, assignmentVersion: assignment.assignment_version };
    const change = { ...target, title: name.value, instructions: text.value, dueAt: due };
    const proposed = task ? reviewTaskRevision(task, change, current) : reviewTaskCreation(assignment, change, current);
    if (!proposed) return setWarning("Vérifiez l’affectation, la version de la tâche et l’échéance avant de poursuivre.");
    setReview(proposed);
  }

  return <form className={styles.editor} onSubmit={submit} autoComplete="off">
    <fieldset disabled={busy || Boolean(review)} hidden={Boolean(review)}>
      <legend>{task ? "Réviser cette consigne" : "Créer une tâche"}</legend>
      {!task && !fixed && <label>Affectation
        <select required autoFocus value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">Choisir un site et un quart</option>
          <AssignmentOptions assignments={assignments} />
        </select>
      </label>}
      {assignment && <div className={styles.fields} key={selected}>
        {!task && <p>{assignment.site_label} · {assignment.title} · {assignment.agent_sub}<br />{period(assignment)}</p>}
        <TaskTextField name="title" label="Titre de la tâche (une ligne)" rows={1}
          fieldRef={titleInput} autoFocus={Boolean(task || fixed)} initial={task?.title} />
        <TaskTextField name="instructions" label="Consigne" rows={4} initial={task?.instructions} hint={hint} />
        <small id={hint}>{privacy}</small>
        <Deadline assignment={assignment} />
        {task && <p>{task.status === "acknowledged"
          ? "L’agent a déjà confirmé sa lecture. Il devra lire et confirmer la nouvelle version."
          : "L’agent n’a pas encore confirmé sa lecture. S’il le fait avant l’enregistrement, vous devrez actualiser la tâche."}</p>}
      </div>}
      {warning && <p className="form-error" role="alert">{warning}</p>}
      <div className={styles.controls}>
        <button className={primary} disabled={!assignment} type="submit">{task ? "Vérifier la révision" : "Vérifier la tâche"}</button>
        <button className={secondary} type="button" onClick={close}>Fermer sans enregistrer</button>
      </div>
    </fieldset>
    {review && <fieldset disabled={busy} onKeyDown={event => {
      if (!busy && event.key === "Escape") { event.preventDefault(); editAgain(); }
    }}>
      <legend>{task ? "Vérifier la révision" : "Vérifier la nouvelle tâche"}</legend>
      {task ? <>
        <h4 ref={reviewHeading} tabIndex={-1}>Version {task.version} → version {task.version + 1}</h4>
        <p>{task.site_label} · {task.assignment_title} · {task.agent_sub}</p>
        <p>Échéance prévue le <RevisionValue field="due_at" value={review.dueAt} /></p>
        {review.changes.length ? <div className={styles.comparison}>
          <RevisionChanges changes={review.changes} beforeLabel="Actuellement" afterLabel="Après enregistrement" />
        </div> : <p className={styles.unchanged}>Le titre, la consigne et l’échéance restent identiques.
          {" "}Enregistrer créera tout de même une nouvelle version.</p>}
        <p>{task.status === "acknowledged"
          ? "La lecture déjà confirmée restera dans l’historique. L’agent devra confirmer la nouvelle version."
          : "L’agent devra confirmer la lecture de la nouvelle version."}</p>
      </> : <>
        <h4 ref={reviewHeading} tabIndex={-1}>Vérifiez le destinataire et la consigne avant la création</h4>
        <CreationSummary review={review} />
        <p>{privacy}</p>
      </>}
      <div className={styles.controls}>
        <button className={secondary} type="button" onClick={() => editAgain()}>Revenir à la saisie</button>
        <button className={primary} type="button" onClick={confirm}>{!task ? "Confirmer la création" : review.changes.length
          ? "Enregistrer la révision" : "Créer une version identique"}</button>
        <button className={secondary} type="button" onClick={() => { review.discard(); close(); }}>Fermer sans enregistrer</button>
      </div>
    </fieldset>}
  </form>;
}

function Completion({ task, busy, save, close }) {
  const hint = useId();
  const field = useRef(null);
  const heading = useRef(null);
  const [review, setReview] = useState(null);
  const [warning, setWarning] = useState("");
  if (review && (busy || review.target !== task)) setReview(null);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
  }, [review]);

  function submit(event) {
    event.preventDefault();
    if (busy || review || document.hidden) return;
    const note = taskTextState("proof", field.current.value);
    if (note.issue) return invalid(field.current, textError("proof", note));
    const next = reviewTaskCompletion(task, field.current.value);
    if (!next) return setWarning("Actualisez la tâche et vérifiez votre quart avant de la terminer.");
    setWarning("");
    setReview(next);
  }
  function editAgain(message = "") {
    review?.discard();
    flushSync(() => {
      setReview(null);
      setWarning(message);
    });
    field.current?.focus();
  }
  function finish() {
    if (busy || !review || document.hidden) return;
    const change = confirmTaskCompletion(review, task, field.current.value);
    if (!change) return editAgain("La tâche ou la note a changé. Relisez l’ensemble avant de confirmer.");
    setReview(null);
    save(change);
  }
  return <form className={styles.editor} onSubmit={submit} autoComplete="off">
    <fieldset disabled={busy || Boolean(review)} hidden={Boolean(review)}>
      <legend>Préparer la fin de la tâche</legend>
      <TaskTextField name="proof" label="Note de réalisation (facultative)" rows={3}
        fieldRef={field} autoFocus hint={hint} />
      <small id={hint}>{privacy} La tâche terminée sera en lecture seule.</small>
      {warning && <p className="form-error" role="alert">{warning}</p>}
      <div className={styles.controls}>
        <button className={primary} type="submit">Relire avant de terminer</button>
        <button className={secondary} type="button" onClick={close}>Revenir à la tâche</button>
      </div>
    </fieldset>
    {review && <fieldset disabled={busy} onKeyDown={event => {
      if (!busy && event.key === "Escape") { event.preventDefault(); editAgain(); }
    }}>
      <legend>Confirmer la réalisation</legend>
      <h4 ref={heading} tabIndex={-1}><bdi>{review.details.title}</bdi> · version {review.details.version}</h4>
      <dl className={styles.reviewDetails}>
        <dt>Site</dt><dd><bdi>{review.details.site_label}</bdi></dd>
        <dt>Affectation</dt><dd><bdi>{review.details.assignment_title}</bdi></dd>
        <dt>Horaire à Montréal</dt><dd>{period(review.details)}</dd>
        <dt>Échéance</dt><dd><time dateTime={review.details.due_at}>{format(review.details.due_at)}</time></dd>
        <dt>Quart commencé le</dt><dd><time dateTime={review.details.shift_started_at}>{format(review.details.shift_started_at)}</time></dd>
        <dt>Consigne</dt><dd><bdi>{review.details.instructions}</bdi></dd>
        <dt>Note de réalisation</dt>
        <dd>{review.change.proof ? <bdi>{review.change.proof}</bdi> : "Aucune note ne sera ajoutée."}</dd>
      </dl>
      <p>La supervision pourra consulter cette réalisation. Vous ne pourrez plus modifier la tâche ni la note après confirmation.</p>
      <div className={styles.controls}>
        <button className={secondary} type="button" onClick={() => editAgain()}>Modifier la note</button>
        <button className={primary} type="button" onClick={finish}>Confirmer la fin</button>
        <button className={secondary} type="button" onClick={() => { review.discard(); close(); }}>Revenir à la tâche</button>
      </div>
    </fieldset>}
  </form>;
}

const revisionFields = { title: "Titre", instructions: "Consigne", due_at: "Échéance" };

function RevisionValue({ field, value }) {
  return field === "due_at" ? <time dateTime={value}>{format(value)}</time> : <bdi>{value}</bdi>;
}

function RevisionChanges({ changes, beforeLabel, afterLabel }) {
  return changes.map(({ field, before, after }) => <div key={field} className={styles.change}>
    <strong>{revisionFields[field]}</strong>
    <dl>
      <dt>{beforeLabel}</dt>
      <dd><RevisionValue field={field} value={before} /></dd>
      <dt>{afterLabel}</dt>
      <dd><RevisionValue field={field} value={after} /></dd>
    </dl>
  </div>);
}

function Revision({ previous, revision, boundary = false }) {
  const [expanded, setExpanded] = useState(boundary);
  const comparison = taskRevision(previous, revision);
  if (!comparison) return null;
  const { from, to, changes } = comparison;
  if (!changes.length) return <p>Versions {from} et {to} · Aucun changement de titre, de consigne ou d’échéance.</p>;
  return <details className={styles.comparison} open={expanded}
    onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Comparer les versions {from} et {to} · {changes.length === 1
      ? "1 champ modifié" : changes.length + " champs modifiés"}</summary>
    {expanded && <RevisionChanges changes={changes} beforeLabel={"Avant · version " + from} afterLabel={"Après · version " + to} />}
  </details>;
}

function History({ task, onDenied }) {
  const [path, setPath] = useState([]);
  const [result, setResult] = useState(null);
  const heading = useRef(null);
  const { id, version, status, agent_sub: agent } = task;
  useLayoutEffect(() => {
    if (!path.length || document.hidden) return;
    const controller = new AbortController();
    const detach = onTaskSuspend(() => controller.abort());
    const anchor = path.at(-1);
    const before = anchor.version + "." + anchor.action;
    const query = { taskId: id, version, status, before };
    loadTaskHistory(query, controller.signal, { onDenied, agent, anchor }).then(outcome => {
      if (outcome && !controller.signal.aborted) setResult({ path, ...outcome });
    });
    return () => {
      detach();
      controller.abort();
    };
  }, [id, version, status, agent, path, onDenied]);
  if (!task.events?.length) return null;
  const current = path.length ? (result?.path === path ? result : null)
    : { page: { events: task.events, has_more: task.events_truncated } };
  const first = current?.page?.events[0];
  const boundary = path.at(-1);
  function move(next) {
    heading.current?.focus();
    setPath(next);
  }
  return <details className={styles.history}>
    <summary>Historique de la tâche</summary>
    <p ref={heading} tabIndex={-1} role="status">
      {current ? "Page " + (path.length + 1) + " · événements par ordre chronologique" : "Lecture de l’historique…"}
    </p>
    {current?.stale && <p role="alert">La tâche a changé ou n’est plus disponible. Actualisez la liste des tâches.</p>}
    {current?.error && <p role="alert">Lecture impossible. Réessayez ou revenez aux événements récents.</p>}
    {task.events_truncated && !current?.stale && <nav aria-label={"Historique de " + task.title} className={styles.controls}>
      <button className={secondary} type="button" disabled={!path.length} onClick={() => move([])}>Derniers événements</button>
      <button className={secondary} type="button" disabled={!path.length} onClick={() => move(path.slice(0, -1))}>Plus récents</button>
      <button className={secondary} type="button" disabled={!current?.page?.has_more || !first}
        onClick={() => move([...path, first])}>Plus anciens</button>
      {current?.error && <button className={secondary} type="button" onClick={() => move([...path])}>Réessayer</button>}
    </nav>}
    {current?.page && boundary?.action === "revise" &&
      <Revision key={boundary.version} previous={current.page.events.at(-1)} revision={boundary} boundary />}
    {current?.page && <ol>
      {current.page.events.map((event, index) => <li key={event.version + "." + event.action}>
        <strong>{actions[event.action] || "Mise à jour"} · version {event.version}</strong>
        <p>{format(event.created_at)} · {event.actor_sub}</p>
        {event.title && <p>{event.title}</p>}
        {event.instructions && <p className={styles.text}>{event.instructions}</p>}
        {event.due_at && <p>Échéance du {format(event.due_at)}</p>}
        {event.action === "revise" && (index > 0
          ? <Revision previous={current.page.events[index - 1]} revision={event} />
          : current.page.has_more && <p>Pour comparer avec la version {event.version - 1}, choisissez « Plus anciens ».</p>)}
        {event.proof && <p className={styles.text}>Note de réalisation — {event.proof}</p>}
      </li>)}
    </ol>}
  </details>;
}

function OverdueNavigation({ snapshot, supervisor, newlyLate, picker, locate }) {
  const [choice, setChoice] = useState(null);
  const hint = useId();
  const field = useId();
  const { tasks } = snapshot;
  const options = overdueTaskChoices(tasks, supervisor, newlyLate);
  if (!options.length) return null;
  const selected = overdueTaskTarget(tasks, supervisor, newlyLate, choice);
  return <nav className={styles.selection} aria-label="Consignes en retard sur cette page">
    <div>
      <label htmlFor={field}>En retard sur cette page ({options.length})</label>
      <select ref={picker} id={field} value={selected ? choice.index : ""} aria-describedby={hint}
        onChange={event => {
          const value = event.currentTarget.value;
          setChoice(options.find(item => String(item.index) === value) ?? null);
        }}>
        <option value="">Choisir une consigne</option>
        {options.map(item => {
          const task = tasks[item.index];
          return <option key={item.id + ":" + item.version} value={item.index}>
            {item.index + 1} · {format(task.due_at)} · {task.title} · {task.site_label}
          </option>;
        })}
      </select>
      {selected && <p className={styles.destination}>
        <strong>{choice.index + 1} · <bdi>{selected.title}</bdi></strong><br/>
        <bdi>{selected.site_label}</bdi> · <time dateTime={selected.due_at}>{format(selected.due_at)}</time>
      </p>}
      <small id={hint}>Numéro sur la page, échéance, titre et site. Depuis la fiche, Échap revient à ce choix.</small>
    </div>
    <button type="button" className={secondary} disabled={!selected} onClick={() => locate(choice)}>
      Aller à la consigne
    </button>
  </nav>;
}

function TaskCard({ task, index, cards, back, newlyLate, supervisor, editor, open, save, busy, suspended, onDenied, now }) {
  const heading = useId();
  const current = taskEditorKey(task);
  const disabled = busy || Boolean(editor);
  const canAct = task.can_act && (supervisor || Boolean(task.shift_id && task.shift_started_at))
    && ["pending", "acknowledged"].includes(task.status);
  const close = () => open(null);
  return <article className={styles.card} aria-labelledby={heading} tabIndex={-1}
    ref={node => {
      if (node) cards.current.set(task, node);
      else cards.current.delete(task);
    }}
    onKeyDown={event => {
      if (event.target === event.currentTarget && event.key === "Escape") back();
    }}>
    <div className={styles.meta}>
      <strong>{supervisor && !task.can_act && task.status === "pending" ? "Non lue" : status[task.status] || "Lecture seule"}</strong>
      {(task.overdue || newlyLate) && <strong className={styles.late}>En retard</strong>}
      <span>Version {task.version}</span>
    </div>
    <h3 id={heading}>{index + 1} · <bdi>{task.title}</bdi></h3>
    <p>{task.site_label} · {task.assignment_title}{supervisor && <> · {task.agent_sub}</>}</p>
    <p>{period(task)}</p>
    <p className={styles.due}>Échéance du <time dateTime={task.due_at}>{format(task.due_at)}</time></p>
    <p className={styles.text}>{task.instructions}</p>
    {!supervisor && canAct && <p>Quart commencé le <time dateTime={task.shift_started_at}>{format(task.shift_started_at)}</time></p>}
    {task.proof && <p className={styles.text}>Note de réalisation — {task.proof}</p>}
    {canAct ? editor === current ? (
      supervisor ? <TaskEditor task={task} busy={busy} save={save} close={close} now={now} />
        : <Completion task={task} busy={busy} save={save} close={close} />
    ) : (
      !supervisor && task.status === "pending"
        ? <button className={primary} disabled={disabled} type="button"
            onClick={() => save({ action: "acknowledge", taskId: task.id, version: task.version, shiftId: task.shift_id })}>
            J’ai lu la consigne
          </button>
        : <button className={supervisor ? secondary : primary} type="button" disabled={disabled}
            onClick={() => open(current)}>{supervisor ? "Réviser la consigne" : "Terminer la tâche"}</button>
    ) : task.status !== "completed" && <p>Lecture seule pour cette affectation.
      {supervisor && task.inactive_reason && <> {inactiveReasons[task.inactive_reason]}</>}
    </p>}
    {supervisor && !suspended && <History key={task.status} task={task} onDenied={onDenied} />}
  </article>;
}

const firstPages = { tasks: [], assignments: [] };
const supervisorViews = {
  all: "Toutes", open: "À faire", overdue: "En retard", completed: "Terminées", inactive: "Inactives non terminées"
};
const agentViews = {
  all: "Toutes", pending: "À lire", acknowledged: "À terminer", late: "En retard", done: "Terminées"
};

function PageControls({ label, snapshot, list, disabled, move }) {
  const path = snapshot.paths[list];
  const next = snapshot[list + "_next"];
  if (!path.length && !next) return null;
  return <nav aria-label={label} className={styles.controls}>
    <strong>{label} · page {path.length + 1} sur {siteTaskRange(snapshot, list).pages}</strong>
    <button type="button" className={secondary} disabled={disabled || !path.length}
      onClick={() => move([])}>Début</button>
    <button type="button" className={secondary} disabled={disabled || !path.length}
      onClick={() => move(path.slice(0, -1))}>Précédente</button>
    <button type="button" className={secondary} disabled={disabled || !next}
      onClick={() => move([...path, next])}>Suivante</button>
  </nav>;
}

export default function SiteTasks({ supervisor = false }) {
  const endpoint = supervisor ? "/api/supervision/tasks" : "/api/agent/tasks";
  const views = supervisor ? supervisorViews : agentViews;
  const heading = useId();
  const request = useRef(null);
  const locked = useRef(false);
  const writing = useRef(false);
  const contents = useRef(null);
  const pageStatus = useRef(null);
  const cards = useRef(new Map());
  const picker = useRef(null);
  const [snapshot, setSnapshot] = useState(null);
  // Retain only the directory cursors and versioned choice across a lost
  // response. A retry must not silently widen to all assignments.
  const [selection, setSelection] = useState(null);
  const [filter, setFilter] = useState(undefined);
  const [editor, setEditor] = useState(null);
  const [assignment, setAssignment] = useState("");
  const [suspended, setSuspended] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [feedback, setFeedback] = useState("");
  const [newlyLate, setNewlyLate] = useState(null);
  const visibleWindow = useRef(null);

  const expirePage = useCallback(() => {
    visibleWindow.current = null;
    const uncertain = interruptTaskPanel({ locked, contents, request, writing });
    // A changed list can also invalidate its totals and cursors. Remove the
    // whole page and any completion note, then require a fresh first page.
    setSnapshot(null);
    setNewlyLate(null);
    setSelection(null);
    setEditor(null);
    setAssignment("");
    setSuspended(true);
    setFeedback("");
    setBusy(false);
    setError(uncertain
      ? "Fin de la période de consultation. Enregistrement non confirmé. Actualisez et vérifiez avant de réessayer."
      : supervisor ? "La période de consultation d’une tâche ou d’une affectation est terminée. Actualisez pour revenir au début du répertoire."
      : "La période de consultation de ces consignes est terminée. Actualisez pour voir vos tâches en cours.");
  }, [supervisor]);

  useLayoutEffect(() => {
    if (!snapshot) return;
    const { remaining } = snapshot;
    visibleWindow.current = remaining;
    const stop = watchTaskWindow(remaining, expirePage);
    return () => {
      stop();
      visibleWindow.current = null;
    };
  }, [snapshot, expirePage]);

  useLayoutEffect(() => {
    if (!snapshot || suspended) return;
    const { remaining, tasks, readAt } = snapshot;
    return watchTaskOverdue(tasks, supervisor, readAt, ids => {
      if (!locked.current && !document.hidden && visibleWindow.current === remaining && remaining() > 0) {
        setNewlyLate(ids);
      }
    });
  }, [snapshot, suspended, supervisor]);

  function currentWindow() {
    if (!snapshot || visibleWindow.current !== snapshot.remaining) return false;
    if (snapshot.remaining() > 0) return true;
    expirePage();
    return false;
  }

  function open(next) {
    if (locked.current || document.hidden || !currentWindow()) return;
    setAssignment(next === "create" ? selection?.scope ?? "" : "");
    setEditor(next);
    setError("");
    setConfirmation("");
    setFeedback("");
  }

  // One request chain at a time. Never retry a write automatically, even if
  // the following read fails. Only a new server snapshot can reopen actions.
  const sync = useCallback(async (change, paths = firstPages, resume = null, displayed) => {
    if (request.current || document.hidden || (locked.current && !resume) || (resume && change)) return;
    const controller = new AbortController();
    request.current = controller;
    writing.current = !!change;
    setSelection(paths.scope ? { scope: paths.scope, assignments: paths.assignments } : null);
    setBusy(true);
    setError("");
    setConfirmation("");
    setFeedback("");
    let reading = !change;
    try {
      if (change) {
        const result = supervisor ? await requestSiteTasks(endpoint, change, controller.signal)
          : await requestAgentProgress(change, displayed, controller.signal);
        if (controller.signal.aborted) return;
        writing.current = false;
        if (result.kind === "invalid") {
          setError("Vérifiez les champs de la tâche et son échéance avant de réessayer.");
          return;
        }
        if (result.kind !== "saved") {
          if (result.kind === "conflict" || result.kind === "denied") setSelection(null);
          setSnapshot(null);
          setEditor(null);
          setError(result.kind === "conflict" && change.action === "revise"
            ? "Révision refusée. Actualisez et vérifiez la version, la lecture de l’agent et l’échéance avant de réviser."
            : result.kind === "conflict"
            ? "Action refusée. Actualisez et vérifiez la consigne, le quart et l’échéance."
            : result.kind === "denied" ? "Accès ou tâche indisponible. Actualisez la liste."
            : "Enregistrement non confirmé. La tâche a peut-être été modifiée. Actualisez et vérifiez avant de réessayer.");
          return;
        }
        setConfirmation(actions[change.action] + ".");
        reading = true;
      }
      if (!resume) {
        setEditor(null);
        setSnapshot(null);
      }
      const params = new URLSearchParams();
      if (supervisor && paths.scope) params.set("assignment", paths.scope);
      if (paths.filter) params.set(supervisor ? "filter" : "work", paths.filter);
      if (paths.tasks.length) params.set("tasks", paths.tasks.at(-1));
      if (supervisor && paths.assignments.length) params.set("assignments", paths.assignments.at(-1));
      const finishWindow = supervisor ? beginSupervisorTaskRead() : beginAgentTaskRead();
      const { kind, data, readAt, visibleUntil } = await requestSiteTasks(params.size ? endpoint + "?" + params : endpoint, null, controller.signal);
      if (controller.signal.aborted) return;
      if (kind !== "page" || !validSiteTaskSnapshot(data, supervisor, paths)) {
        if (kind === "conflict" || kind === "denied") setSelection(null);
        if (resume && (kind === "conflict" || kind === "denied")) {
          setSnapshot(null);
          setEditor(null);
          setAssignment("");
          setError("La page ou l’accès a changé. La saisie a été fermée. Actualisez pour revenir au début.");
          return;
        }
        setError(kind === "conflict" ? "La liste ou l’affectation a changé. Actualisez pour revenir au début."
          : "Liste indisponible. Réessayez avec le bouton Actualiser.");
        return;
      }
      const remaining = finishWindow(supervisor ? data : data.tasks, readAt, visibleUntil);
      if (remaining() <= 0) {
        expirePage();
        return;
      }
      if (resume) {
        if (resume.editor && !canKeepTaskEditor(resume.snapshot, data, resume.editor, supervisor, resume.assignment)) {
          setEditor(null);
          setAssignment("");
          setError("La tâche, le quart ou l’affectation a changé. La saisie a été fermée sans envoi.");
        }
        locked.current = false;
        setSuspended(false);
      }
      setNewlyLate(null);
      const now = supervisor ? () => supervisorTaskTime(visibleUntil, remaining) : undefined;
      setSnapshot({ ...data, paths, remaining, readAt, now });
      const list = (paths.scope ? "Affectation sélectionnée · " : "Tâches · ") + views[paths.filter ?? "all"];
      const summary = list + " · " + siteTaskSummary(data, "tasks") + (supervisor
        ? ". Répertoire · " + siteTaskSummary(data, "assignments") : "") + ".";
      setFeedback(summary);
    } catch {
      if (controller.signal.aborted) return;
      if (!resume) {
        setSnapshot(null);
        setEditor(null);
      }
      setError(reading
        ? "Impossible de charger les tâches. Actualisez la liste."
        : "Enregistrement non confirmé. Actualisez la liste avant de réessayer.");
    } finally {
      if (request.current === controller) {
        writing.current = false;
        request.current = null;
        setBusy(false);
      }
    }
  }, [endpoint, supervisor, views, expirePage]);

  const denyHistory = useCallback(() => {
    const uncertain = interruptTaskPanel({ locked, contents, request, writing });
    // A denial is stronger than tab suspension. Unmount every history
    // reader and editor before another response can publish a snapshot.
    flushSync(() => {
      setSnapshot(null);
      setNewlyLate(null);
      setSelection(null);
      setAssignment("");
      setEditor(null);
      setBusy(false);
      setSuspended(true);
      setFeedback("");
      setError(uncertain
        ? "Accès aux tâches interrompu. Enregistrement non confirmé. Actualisez et vérifiez avant de réessayer."
        : "Accès aux tâches indisponible. La liste et les formulaires ont été fermés.");
    });
    pageStatus.current?.focus();
  }, []);

  const suspend = useEffectEvent(() => {
    if (locked.current && !request.current) return;
    const uncertain = interruptTaskPanel({ locked, contents, request, writing });
    setSuspended(true);
    setNewlyLate(null);
    setBusy(false);
    // Keep a confirmed write message, but drop the previous page summary.
    setFeedback("");
    if (uncertain || !editor || (editor === "create" && !assignment)) {
      setEditor(null);
      setAssignment("");
      setSnapshot(null);
    }
    if (uncertain) {
      setError("Enregistrement non confirmé. Vérifiez la liste avant toute nouvelle action.");
    }
  });

  useLayoutEffect(() => {
    const detach = onTaskSuspend(() => suspend());
    if (!locked.current) sync();
    return () => {
      detach();
      request.current?.abort();
      request.current = null;
    };
  }, [sync]);

  function refresh() {
    if (locked.current) {
      sync(null, snapshot?.paths ?? { ...firstPages, ...selection, filter }, { snapshot, editor, assignment });
      return;
    }
    if (editor && !window.confirm("Actualiser fermera le formulaire sans enregistrer vos modifications. Continuer ?")) return;
    sync(null, { ...firstPages, ...selection, filter });
  }

  function save(change) {
    if (locked.current || document.hidden || !currentWindow()) return;
    // Writes have no query string. Their result may move between pages.
    sync(change, { ...firstPages, ...selection, filter }, null, snapshot.tasks);
  }

  function chooseAssignment(scope) {
    if (!supervisor || locked.current || busy || editor || request.current || !currentWindow() || filter === "inactive") return;
    if (scope && !snapshot.assignments.some(item => assignmentKey(item) === scope)) return;
    pageStatus.current?.focus();
    sync(null, { ...firstPages, assignments: snapshot.paths.assignments, filter, scope });
  }

  function chooseView(view) {
    if (locked.current || busy || editor || request.current || (selection && view === "inactive")) return;
    const next = view === "all" ? undefined : view;
    if (snapshot && (filter === next || !currentWindow())) return;
    pageStatus.current?.focus();
    setFilter(next);
    sync(null, { ...firstPages, assignments: snapshot?.paths.assignments ?? [], ...selection, filter: next });
  }

  function move(key, path) {
    if (locked.current || busy || editor || !snapshot || !currentWindow()) return;
    pageStatus.current?.focus();
    sync(null, { ...snapshot.paths, [key]: path });
  }

  function canLocate() {
    return !suspended && !busy && !editor && !locked.current && !request.current &&
      !document.hidden && currentWindow();
  }
  function locate(choice) {
    if (!canLocate()) return;
    const task = overdueTaskTarget(snapshot.tasks, supervisor, newlyLate, choice);
    if (task) cards.current.get(task)?.focus();
  }
  function backToPicker() {
    if (canLocate()) picker.current?.focus();
  }

  return <section className={`assignment-panel ${styles.panel}`} aria-labelledby={heading}>
    <div className="supervision-head">
      <div>
        <span className="section-kicker">CONSIGNES DE POSTE</span>
        <h2 id={heading}>{supervisor ? "Tâches de site" : "Mes tâches de site"}</h2>
      </div>
      <div className={styles.controls}>
        <button type="button" className={secondary} disabled={busy} onClick={refresh}>Actualiser</button>
        {!suspended && supervisor && snapshot?.assignments.length > 0 && <button type="button" className={primary}
          disabled={busy || Boolean(editor)} onClick={() => open("create")}>Nouvelle tâche</button>}
      </div>
    </div>
    <p className="muted">{supervisor
      ? "Chaque tâche est liée à une affectation. Après un changement d’horaire ou d’agent, créez une nouvelle tâche pour l’affectation mise à jour."
      : "Confirmez la lecture de chaque consigne avant de terminer la tâche. Ces actions exigent un quart actif pendant les heures de l’affectation. Actualisez après votre pointage."}</p>
    <div className={styles.controls} role="group" aria-label="Filtrer les tâches">
      {Object.entries(views).map(([key, label]) => {
        const selected = key === (filter ?? "all");
        return <button key={key} type="button" aria-pressed={selected}
          className={selected ? primary : secondary}
          disabled={busy || suspended || Boolean(editor) || Boolean(selection && key === "inactive")}
          onClick={() => chooseView(key)}>{label}</button>;
      })}
    </div>
    <p className={styles.caption}>{supervisor
      ? "« À faire » inclut les retards. « Inactives non terminées » indique pourquoi une consigne reste en lecture seule. Les tâches sont consultables jusqu’à 14 jours après la fin prévue."
      : "« À terminer » regroupe les consignes dont vous avez confirmé la lecture. « En retard » inclut aussi celles qui restent à lire."}</p>
    <div role="status" ref={pageStatus} tabIndex={-1}>
      {confirmation && confirmation + " "}{busy ? "Mise à jour des tâches…" : feedback}
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {selection && !snapshot && !suspended && !busy && <button type="button" className={secondary}
      onClick={() => sync(null, { ...firstPages, filter })}>Revenir à toutes les affectations</button>}
    {suspended && <p role="status">Consignes masquées. Actualisez pour vérifier vos accès et les tâches.
      {editor && " La saisie reprendra si la même tâche ou affectation reste disponible sur cette page."}</p>}
    {snapshot && <div ref={contents} hidden={suspended} inert={suspended}>
      <p className={styles.caption}>Heure de Montréal, avec décalage UTC. Les retards se mettent à jour sur les tâches affichées.
        {" "}Pour inclure les nouveaux retards dans la vue « En retard » et ses totaux, choisissez Actualiser.</p>
      <div role="status" aria-atomic="true">
        {newlyLate?.size > 0 && (newlyLate.size === 1
          ? "Une tâche de cette page est passée en retard depuis l’actualisation."
          : newlyLate.size + " tâches de cette page sont passées en retard depuis l’actualisation.")}
      </div>
      {supervisor && !selection && <PageControls label="Répertoire des affectations" snapshot={snapshot}
        list="assignments" disabled={busy || Boolean(editor)} move={path => move("assignments", path)} />}
      {supervisor && filter !== "inactive" && snapshot.assignments.length > 0 &&
        <AssignmentFilter assignments={snapshot.assignments} scope={snapshot.paths.scope}
          disabled={busy || suspended || Boolean(editor)} choose={chooseAssignment} />}
      {supervisor && !snapshot.assignments.length && <p>Aucune affectation disponible pour créer une tâche.</p>}
      {supervisor && editor === "create" && <TaskEditor assignments={snapshot.assignments} fixed={Boolean(selection)} now={snapshot.now}
        selected={assignment} setSelected={setAssignment} busy={busy || suspended} save={save} close={() => open(null)} />}
      <PageControls label="Tâches" snapshot={snapshot} list="tasks"
        disabled={busy || Boolean(editor)} move={path => move("tasks", path)} />
      {!suspended && !busy && !editor && <OverdueNavigation snapshot={snapshot}
        supervisor={supervisor} newlyLate={newlyLate} picker={picker} locate={locate} />}
      {snapshot.tasks.length === 0 ? <p className="muted">{filter
        ? "Aucune tâche dans la vue « " + views[filter] + " »." : "Aucune tâche à afficher."}</p> :
        <div className={styles.list}>
          {snapshot.tasks.map((task, index) => <TaskCard key={task.id + ":" + task.version} task={task}
            index={index} cards={cards} back={backToPicker}
            onDenied={denyHistory} newlyLate={newlyLate?.has(task.id)} now={snapshot.now}
            supervisor={supervisor} suspended={suspended} busy={busy || suspended} editor={editor} open={open} save={save} />)}
        </div>}
      {(snapshot.tasks_next || snapshot.paths.tasks.length > 0) && <button type="button" className={secondary}
        onClick={() => pageStatus.current?.focus()}>Retour à la navigation des tâches ↑</button>}
    </div>}
  </section>;
}
