"use client";
import { useEffect, useRef, useState } from "react";
import { fetchAssignmentHistory } from "../../lib/assignment-history.mjs";

import { formatAssignmentTime } from "../../lib/assignment-time.mjs";
function Timestamp({ value }) {
  return <time dateTime={value}>{formatAssignmentTime(value)}</time>;
}
function Snapshot({ label, value }) {
  return <p>
    <strong>{label}</strong> · {value.title} · {value.agentSub} · {value.siteLabel}<br/>
    <Timestamp value={value.startsAt}/> → <Timestamp value={value.endsAt}/>
  </p>;
}
export default function AssignmentHistory({ id, revision, onDenied }) {
  const [query, setQuery] = useState({ page: 1, revision: null, minimumRevision: revision });
  const [result, setResult] = useState(null);
  const heading = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    function finish(value) {
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      if (value?.denied) return onDenied();
      if (value?.data) setResult({ id, query, data: value.data });
      else setResult({ id, query, error: value?.stale
        ? "L’historique a changé. Actualisez pour reprendre au début."
        : value?.missing ? "Ce mandat n’est plus disponible."
        : "Historique indisponible. Actualisez pour réessayer." });
    }
    const timer = setTimeout(() => {
      finish(null);
      controller.abort();
    }, 15000);
    fetchAssignmentHistory(id, query, controller.signal).then(finish, () => finish(null));
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, query, onDenied]);

  const response = result?.id === id && result.query === query ? result : null;
  const data = response?.data;
  function go(page, revision) {
    heading.current?.focus();
    setQuery({ page, revision, minimumRevision: data?.revision ?? query.minimumRevision });
  }
  const navigation = <div className="shift-buttons">
    <button type="button" className="button button-outline button-small" disabled={!response}
      onClick={() => go(1, null)}>Actualiser l’historique</button>
    <button type="button" className="button button-outline button-small" disabled={!data || data.page === 1}
      onClick={() => go(data.page - 1, data.revision)}>Plus récents</button>
    <button type="button" className="button button-outline button-small" disabled={!data?.has_more}
      onClick={() => go(data.page + 1, data.revision)}>Plus anciens</button>
  </div>;
  return <aside className="assignment-history" aria-labelledby={"history-" + id}>
    <h3 id={"history-" + id} tabIndex={-1} ref={heading}>Historique des changements</h3>
    {!response && <p role="status">Lecture de l’historique…</p>}
    {response?.error && <p role="alert">{response.error}</p>}
    {data && <p role="status">Page {data.page} · {data.events.length} sur {data.revision} · heure de Montréal</p>}
    {navigation}
    {data?.events.map((event, index) => <article key={[data.revision, data.page, index].join("-")}>
      <p><strong><Timestamp value={event.changed_at}/></strong> · Superviseur · {event.actor_sub}</p>
      <Snapshot label="Avant" value={event.previous_values}/>
      <Snapshot label="Après" value={event.current_values}/>
    </article>)}
    {data && !data.events.length && <p>Aucune modification d’horaire enregistrée.</p>}
    {data?.events.length > 5 && navigation}
  </aside>;
}
