"use client";
import { useEffect, useState } from "react";
import { categories } from "../../lib/incidents.mjs";
import { journalPath, validJournalPage } from "../../lib/incident-journal.mjs";

const labels = {
  access: "Accès", safety: "Sécurité", property: "Biens",
  medical: "Situation nécessitant une assistance", other: "Autre"
};

async function readJournal(query, signal) {
  const response = await fetch(journalPath(query), { cache: "no-store", signal });
  if (response.status === 404) return { error: "Cette page n’est plus disponible. Revenez à la première page." };
  if (!response.ok) throw Error();
  const page = await response.json();
  if (!validJournalPage(page, query)) throw Error();
  return { page };
}

function Entries({ incidents }) {
  return <div className="incidents-list">
    {incidents.map(incident => <article key={incident.id}>
      <span>{labels[incident.category]} · <time dateTime={incident.created_at}>
        {new Date(incident.created_at).toLocaleString("fr-CA")}
      </time></span>
      <p>{incident.summary}</p>
    </article>)}
    {!incidents.length && <p className="muted">Aucun incident à afficher.</p>}
  </div>;
}

function JournalPage({ query, change }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let current = true;
    readJournal(query, controller.signal).then(value => {
      if (current && !document.hidden) setResult({ query, ...value });
    }).catch(() => {
      if (current && !document.hidden) setResult({ query, error: "Journal indisponible. Actualisez pour réessayer." });
    }).finally(() => clearTimeout(timeout));
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [query]);
  const { path, category } = query;
  const response = result?.query === query ? result : null;
  const page = response?.page;
  return <>
    <p className="muted">Journal interne en lecture seule. Ces filtres ne modifient pas le rapport destiné au client.</p>
    <label className="journal-filter">Catégorie
      <select value={category} onChange={event => change({ category: event.target.value, path: [] })}>
        <option value="">Toutes les catégories</option>
        {categories.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select>
    </label>
    <nav className="shift-buttons" aria-label="Pages du journal interne">
      <button type="button" className="button button-outline button-small" disabled={!response}
        onClick={() => change({ category, path: [] })}>{path.length ? "Première page" : "Actualiser le journal"}</button>
      <button type="button" className="button button-outline button-small" disabled={!response || !path.length}
        onClick={() => change({ category, path: path.slice(0,-1) })}>Page précédente</button>
      <button type="button" className="button button-outline button-small" disabled={!page?.next_after}
        onClick={() => change({ category, path: [...path, page.next_after] })}>Page suivante</button>
    </nav>
    {!response && <p role="status">Consultation du journal…</p>}
    {response?.error && <p role="alert" className="form-error">{response.error}</p>}
    {page && <><p role="status">Page {path.length + 1} · {page.incidents.length} sur cette page</p>
      <Entries incidents={page.incidents}/></>}
  </>;
}

export default function IncidentJournal({ ready, recent }) {
  const [query, setQuery] = useState(null);
  return <section aria-label="Journal opérationnel">
    <div className="supervision-head incident-head">
      <div><span className="section-kicker">JOURNAL OPÉRATIONNEL</span>
        <h2>{query ? "Historique des incidents" : "Incidents récents"}</h2></div>
      <button type="button" className="button button-outline button-small" disabled={!ready && !query}
        onClick={() => setQuery(query ? null : { category: "", path: [] })}>
        {query ? "Revenir aux incidents récents" : "Parcourir le journal"}
      </button>
    </div>
    {/* Unmount sensitive entries on every board invalidation. Retain only
        the navigation state while the supervisor session is rechecked. */}
    {ready && (query ? <JournalPage query={query} change={setQuery}/> : <Entries incidents={recent}/>)}
  </section>;
}
