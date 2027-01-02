"use client";
import { useEffect, useRef, useState } from "react";
import { validHistoryPage } from "../../lib/assignment-history.mjs";

// Include the offset so the two local 01:30 shifts on a fall-back day differ.
const local = new Intl.DateTimeFormat("fr-CA", {
  day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "shortOffset"
});
function Timestamp({ value }) {
  return <time dateTime={value}>{local.format(new Date(value))}</time>;
}
function Snapshot({ label, value }) {
  return <p>
    <strong>{label}</strong> · {value.title} · {value.agentSub} · {value.siteLabel}<br/>
    <Timestamp value={value.startsAt}/> → <Timestamp value={value.endsAt}/>
  </p>;
}
async function readHistory(id, query, signal) {
  const params = new URLSearchParams({ id, page: String(query.page) });
  if (query.revision !== null) params.set("revision", query.revision);
  const response = await fetch("/api/supervision/assignments/history?" + params, { cache: "no-store", signal });
  if (response.status === 409) return { error: "L’historique a changé. Actualisez pour reprendre au début." };
  if (!response.ok) throw Error();
  const data = await response.json();
  if (!validHistoryPage(data, query)) throw Error();
  return { data };
}

export default function AssignmentHistory({ id }) {
  const [query, setQuery] = useState({ page: 1, revision: null });
  const [result, setResult] = useState(null);
  const heading = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let current = true;
    readHistory(id, query, controller.signal).then(value => {
      if (current) setResult({ query, ...value });
    }).catch(() => {
      if (current) setResult({ query, error: "Historique indisponible. Actualisez pour réessayer." });
    }).finally(() => clearTimeout(timer));
    return () => { current = false; clearTimeout(timer); controller.abort(); };
  }, [id, query]);

  const response = result?.query === query ? result : null;
  const data = response?.data;
  function go(page, revision) {
    heading.current?.focus();
    setQuery({ page, revision });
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
    {data && <p role="status">Page {data.page} · {data.events.length} sur {data.revision} · heure locale</p>}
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
