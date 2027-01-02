"use client";
import { useEffect, useId, useRef, useState } from "react";
import { compareRequestedEdit, fetchAssignmentReview, reviewAction } from "../../lib/assignment-review.mjs";
import { formatAssignmentTime } from "../../lib/assignment-time.mjs";
import styles from "./assignment-review.module.css";

const button = "button button-outline button-small";
const status = value => value === "scheduled" ? "Planifié" : "Annulé";
const fields = [
  ["Mandat", "title"], ["Agent", "agent_sub"], ["Site", "site_label"],
  ["Début", "starts_at", formatAssignmentTime], ["Fin", "ends_at", formatAssignmentTime],
  ["État", "status", status],
];

export default function AssignmentReview({ opened, requested, stale, onReopen, onResume, onDismiss, onDenied }) {
  const id = useId();
  const heading = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    let active;
    let timer;
    function stop() {
      active?.abort();
      window.clearTimeout(timer);
    }
    function refresh() {
      stop();
      setResult(null);
      if (document.hidden) return;
      const owner = new AbortController();
      active = owner;
      function finish(data) {
        if (owner.signal.aborted) return;
        window.clearTimeout(timer);
        if (data?.denied) return onDenied();
        setResult({ opened, attempt, data });
      }
      timer = window.setTimeout(() => {
        finish(null);
        owner.abort();
      }, 15000);
      fetchAssignmentReview(opened, owner.signal).then(finish, () => finish(null));
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [opened, attempt, onDenied]);

  const current = result?.opened === opened && result.attempt === attempt ? result : null;
  const latest = current?.data?.assignment;
  const differences = compareRequestedEdit(opened, latest, requested);
  const action = reviewAction(opened, latest, stale);
  function proceed() {
    if (reviewAction(opened, latest, stale) !== action) return setAttempt(n => n + 1);
    if (action === "reopen") onReopen(latest);
    if (action === "resume") onResume();
  }
  return <section className={styles.review} aria-labelledby={id}>
    <h3 ref={heading} tabIndex={-1} id={id}>Comparer le mandat enregistré</h3>
    <p>Votre saisie reste dans le formulaire. Les heures affichées sont celles de Montréal.</p>
    {!current && <p role="status">Relecture du mandat en cours…</p>}
    {current && !latest && <p role="alert" className="form-error">
      {current.data?.missing ? "Ce mandat n’est plus visible dans la liste de votre organisation."
        : "Comparaison indisponible. Réessayez avant de reprendre."}
    </p>}
    {latest && <>
      <p role="status">Version ouverte {opened.revision} · Version relue {latest.revision}</p>
      {differences === null ? <p>Comparaison avec votre saisie indisponible.</p> : <p role="status">
        {differences.length === 0
          ? "Les valeurs relues correspondent à votre demande."
          : differences.length === 1
            ? "Un champ diffère de votre demande."
            : differences.length + " champs diffèrent de votre demande."}
        {!stale && " La comparaison ne confirme pas l’enregistrement. Vérifiez l’historique avant de reprendre."}
      </p>}
      <dl className={styles.details}>
        {fields.map(([label, key, format = value => value]) => {
          const siteChanged = key === "site_label" && latest.site_id !== opened.site_id;
          const different = siteChanged || latest[key] !== opened[key];
          const mismatch = differences?.includes(key);
          return <div key={key}>
            <dt>{label}{different && <strong> · modifié depuis l’ouverture</strong>}
              {mismatch && <strong> · écart avec la demande</strong>}</dt>
            <dd>{(different || mismatch) && <span>À l’ouverture · {format(opened[key])}</span>}
              {differences && <span>Demandé · {format(requested[key])}</span>}
              <strong>À la relecture · {format(latest[key])}</strong>
              {siteChanged && latest[key] === opened[key] && <span>Le site a changé depuis l’ouverture malgré le même nom.</span>}
              {mismatch && key === "site_label" && requested[key] === latest[key] &&
                <span>Le site demandé et le site relu portent le même nom, mais sont distincts.</span>}
            </dd>
          </div>;
        })}
      </dl>
      {action === "unavailable" && <p>Seuls les mandats planifiés qui n’ont pas commencé peuvent être modifiés.</p>}
      {action === "refresh" &&
        <p role="alert">La version relue ne permet pas de reprendre. Actualisez la comparaison.</p>}
    </>}
    <div className={styles.actions}>
      <button type="button" className={button} disabled={!current}
        onClick={() => setAttempt(n => n + 1)}>Actualiser la comparaison</button>
      {action === "reopen" && <button type="button" className={button}
        onClick={proceed}>Effacer ma saisie et ouvrir la version relue</button>}
      {action === "resume" && <button type="button" className={button}
        onClick={proceed}>Reprendre ma saisie sans envoyer</button>}
      <button type="button" className={button} onClick={onDismiss}>Quitter et effacer ma saisie</button>
    </div>
  </section>;
}
