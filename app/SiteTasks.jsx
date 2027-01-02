"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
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
const format = value => new Date(value).toLocaleString("fr-CA", {
  dateStyle: "medium", timeStyle: "short",
});
const period = item => format(item.starts_at) + " – " + format(item.ends_at);
const assignmentKey = item => item.id + ":" + item.assignment_version;

// Keep the device-local convention of the assignment editor. Only UTC crosses the API.
function localInput(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function invalid(field, message) {
  field.setCustomValidity(message);
  field.reportValidity();
  field.setCustomValidity("");
}

function TaskEditor({ assignments, task, busy, save, close }) {
  const [selected, setSelected] = useState("");
  const assignment = task || assignments.find(item => assignmentKey(item) === selected);
  const deadline = localInput(task?.due_at);
  const hint = useId();

  function submit(event) {
    event.preventDefault();
    if (!assignment || busy) return;
    const { title, instructions, dueAt } = event.currentTarget.elements;
    const name = title.value.trim();
    const text = instructions.value.trim();
    if ([...name].length < 3) return invalid(title, "Saisissez un titre d’au moins 3 caractères.");
    if ([...text].length < 5) return invalid(instructions, "Précisez la consigne en au moins 5 caractères.");
    // Preserve the original instant on an unchanged deadline, including at the fall clock change.
    const due = new Date(task && dueAt.value === deadline ? task.due_at : dueAt.value);
    if (!Number.isFinite(due.getTime()) || localInput(due) !== dueAt.value) {
      return invalid(dueAt, "Choisissez une date et une heure locales valides.");
    }
    if (due.getTime() <= Date.now() || due < new Date(assignment.starts_at) || due > new Date(assignment.ends_at)) {
      return invalid(dueAt, "Choisissez une échéance future comprise dans les heures de l’affectation.");
    }
    const target = task
      ? { action: "revise", taskId: task.id, version: task.version }
      : { action: "create", assignmentId: assignment.id, assignmentVersion: assignment.assignment_version };
    save({ ...target, title: name, instructions: text, dueAt: due.toISOString() });
  }

  return <form className={styles.editor} onSubmit={submit} autoComplete="off">
    <fieldset disabled={busy}>
      <legend>{task ? "Réviser cette consigne" : "Créer une tâche"}</legend>
      {!task && <label>Affectation
        <select required autoFocus value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">Choisir un site et un quart</option>
          {assignments.map(item => <option key={assignmentKey(item)} value={assignmentKey(item)}>
            {item.site_label} · {item.title} · {item.agent_sub} · {period(item)}
          </option>)}
        </select>
      </label>}
      {assignment && <div className={styles.fields} key={selected}>
        {!task && <p>{assignment.site_label} · {assignment.title} · {assignment.agent_sub}<br />{period(assignment)}</p>}
        <label>Titre de la tâche
          <input name="title" autoFocus={Boolean(task)} required minLength={3} maxLength={140} defaultValue={task?.title} />
        </label>
        <label>Consigne
          <textarea name="instructions" required minLength={5} maxLength={2000} rows={4}
            defaultValue={task?.instructions} aria-describedby={hint} />
        </label>
        <small id={hint}>{privacy}</small>
        <label>Échéance en heure locale
          <input name="dueAt" type="datetime-local" required defaultValue={deadline}
            min={localInput(assignment.starts_at)} max={localInput(assignment.ends_at)} />
        </label>
        {task && <p>Après cette révision, l’agent devra confirmer à nouveau la lecture de la consigne.</p>}
      </div>}
      <div className={styles.controls}>
        <button className={primary} disabled={!assignment} type="submit">{task ? "Enregistrer la révision" : "Créer la tâche"}</button>
        <button className={secondary} type="button" onClick={close}>Fermer sans enregistrer</button>
      </div>
    </fieldset>
  </form>;
}

function Completion({ task, busy, save, close }) {
  const hint = useId();
  function submit(event) {
    event.preventDefault();
    const proof = event.currentTarget.elements.proof.value.trim();
    save({ action: "complete", taskId: task.id, version: task.version, shiftId: task.shift_id, proof });
  }
  return <form className={styles.editor} onSubmit={submit} autoComplete="off">
    <fieldset disabled={busy}>
      <legend>Confirmer que la tâche est terminée</legend>
      <label>Note de réalisation (facultative, 500 caractères maximum)
        <textarea name="proof" autoFocus rows={3} maxLength={500} aria-describedby={hint} />
      </label>
      <small id={hint}>{privacy} La tâche terminée sera en lecture seule.</small>
      <div className={styles.controls}>
        <button className={primary} type="submit">Confirmer la fin</button>
        <button className={secondary} type="button" onClick={close}>Revenir à la tâche</button>
      </div>
    </fieldset>
  </form>;
}

function History({ task }) {
  if (!task.events?.length) return null;
  return <details className={styles.history}>
    <summary>Historique de la tâche</summary>
    {task.events_truncated && <p>Seuls les 20 derniers événements sont affichés.</p>}
    <ol>
      {task.events.map((event, i) => <li key={i}>
        <strong>{actions[event.action] || "Mise à jour"} · version {event.version}</strong>
        <p>{format(event.created_at)} · {event.actor_sub}</p>
        {event.title && <p>{event.title}</p>}
        {event.instructions && <p className={styles.text}>{event.instructions}</p>}
        {event.due_at && <p>Échéance du {format(event.due_at)}</p>}
        {event.proof && <p className={styles.text}>Note de réalisation — {event.proof}</p>}
      </li>)}
    </ol>
  </details>;
}

function TaskCard({ task, supervisor, editor, open, save, busy }) {
  const heading = useId();
  const current = [task.id, task.version, task.shift_id].join(":");
  const disabled = busy || Boolean(editor);
  const canAct = task.can_act && (supervisor || Boolean(task.shift_id && task.shift_started_at))
    && ["pending", "acknowledged"].includes(task.status);
  const close = () => open(null);
  return <article className={styles.card} aria-labelledby={heading}>
    <div className={styles.meta}>
      <strong>{status[task.status] || "Lecture seule"}</strong>
      {task.overdue && <strong className={styles.late}>En retard</strong>}
      <span>Version {task.version}</span>
    </div>
    <h3 id={heading}>{task.title}</h3>
    <p>{task.site_label} · {task.assignment_title}{supervisor && <> · {task.agent_sub}</>}</p>
    <p>{period(task)}</p>
    <p className={styles.due}>Échéance du <time dateTime={task.due_at}>{format(task.due_at)}</time></p>
    <p className={styles.text}>{task.instructions}</p>
    {!supervisor && canAct && <p>Quart commencé le <time dateTime={task.shift_started_at}>{format(task.shift_started_at)}</time></p>}
    {task.proof && <p className={styles.text}>Note de réalisation — {task.proof}</p>}
    {canAct ? editor === current ? (
      supervisor ? <TaskEditor task={task} busy={busy} save={save} close={close} />
        : <Completion task={task} busy={busy} save={save} close={close} />
    ) : (
      !supervisor && task.status === "pending"
        ? <button className={primary} disabled={disabled} type="button"
            onClick={() => save({ action: "acknowledge", taskId: task.id, version: task.version, shiftId: task.shift_id })}>
            J’ai lu la consigne
          </button>
        : <button className={supervisor ? secondary : primary} type="button" disabled={disabled}
            onClick={() => open(current)}>{supervisor ? "Réviser la consigne" : "Terminer la tâche"}</button>
    ) : task.status !== "completed" && <p>Lecture seule pour cette affectation.</p>}
    {supervisor && <History task={task} />}
  </article>;
}

export default function SiteTasks({ supervisor = false }) {
  const endpoint = supervisor ? "/api/supervision/tasks" : "/api/agent/tasks";
  const heading = useId();
  const request = useRef(null);
  const [snapshot, setSnapshot] = useState(null);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  function open(next) {
    setEditor(next);
    setError("");
    setFeedback("");
  }

  // One request chain at a time. Never retry a write automatically, even if
  // the following read fails. Only a new server snapshot can reopen actions.
  const sync = useCallback(async (change) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const options = { signal: controller.signal, credentials: "same-origin", cache: "no-store" };
    setBusy(true);
    setError("");
    setFeedback("");
    let reading = !change;
    try {
      if (change) {
        const response = await fetch(endpoint, {
          ...options, method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change),
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !result.task) {
          const correctable = response.status === 400 || response.status === 422;
          if (!correctable) { setSnapshot(null); setEditor(null); }
          const reason = result.error || "Enregistrement non confirmé.";
          setError(reason);
          return;
        }
        setFeedback(actions[change.action] + ".");
        reading = true;
      }
      setEditor(null);
      setSnapshot(null);
      const response = await fetch(endpoint, options);
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data.tasks) || (supervisor && !Array.isArray(data.assignments))) {
        setError(data.error || "Liste indisponible. Réessayez avec le bouton Actualiser.");
        return;
      }
      setSnapshot(data);
      if (!change) setFeedback("Liste actualisée.");
    } catch {
      if (controller.signal.aborted) return;
      setSnapshot(null);
      setEditor(null);
      setError(reading
        ? "Impossible de charger les tâches. Actualisez la liste."
        : "Enregistrement non confirmé. Actualisez la liste avant de réessayer.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, [endpoint, supervisor]);

  useEffect(() => {
    sync();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [sync]);

  function refresh() {
    if (editor && !window.confirm("Actualiser fermera le formulaire sans enregistrer vos modifications. Continuer ?")) return;
    sync();
  }

  return <section className={`assignment-panel ${styles.panel}`} aria-labelledby={heading}>
    <div className="supervision-head">
      <div>
        <span className="section-kicker">CONSIGNES DE POSTE</span>
        <h2 id={heading}>{supervisor ? "Tâches de site" : "Mes tâches de site"}</h2>
      </div>
      <div className={styles.controls}>
        <button type="button" className={secondary} disabled={busy} onClick={refresh}>Actualiser</button>
        {supervisor && snapshot?.assignments.length > 0 && <button type="button" className={primary}
          disabled={busy || Boolean(editor)} onClick={() => open("create")}>Nouvelle tâche</button>}
      </div>
    </div>
    <p className="muted">{supervisor
      ? "Chaque tâche est liée à une affectation. Après un changement d’horaire ou d’agent, créez une nouvelle tâche pour l’affectation mise à jour."
      : "Confirmez la lecture de chaque consigne avant de terminer la tâche. Ces actions exigent un quart actif pendant les heures de l’affectation. Actualisez après votre pointage."}</p>
    <div role="status">{busy ? "Mise à jour des tâches…" : feedback}</div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {snapshot && <>
      <p className={styles.caption}>Heures de votre appareil ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Les retards sont calculés à la dernière actualisation.</p>
      {snapshot.tasks_truncated && <p>Liste partielle. Seules les 100 premières tâches sont affichées.</p>}
      {supervisor && snapshot.assignments_truncated && <p>Seules les 200 premières affectations sont proposées.</p>}
      {supervisor && !snapshot.assignments.length && <p>Aucune affectation disponible pour créer une tâche.</p>}
      {supervisor && editor === "create" && <TaskEditor assignments={snapshot.assignments}
        busy={busy} save={sync} close={() => open(null)} />}
      {snapshot.tasks.length === 0 ? <p className="muted">Aucune tâche à afficher.</p> :
        <div className={styles.list}>
          {snapshot.tasks.map(task => <TaskCard key={task.id + ":" + task.version} task={task}
            supervisor={supervisor} busy={busy} editor={editor} open={open} save={sync} />)}
        </div>}
    </>}
  </section>;
}
