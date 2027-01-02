"use client";
import { useEffect, useState } from "react";
import { categories } from "../../lib/incidents.mjs";
import { journalTime } from "../../lib/incident-journal.mjs";
import { readIncidentJournal } from "../../lib/supervisor-read.mjs";

const labels = {
  access: "Accès", safety: "Sécurité", property: "Biens",
  medical: "Situation nécessitant une assistance", other: "Autre"
};

const errors = {
  missing: "Cette page n’est plus disponible. Revenez à la première page.",
  timeout: "La lecture du journal a dépassé 15 secondes. Réessayez sur la même page.",
  unavailable: "Journal indisponible. Réessayez sur la même page."
};

function Entries({ incidents }) {
  return <div className="incidents-list">
    {incidents.map(incident => <article key={incident.id}>
      <span>{labels[incident.category]} · <time dateTime={incident.created_at}>
        {journalTime(incident.created_at)}
      </time></span>
      <p>{incident.summary}</p>
    </article>)}
    {!incidents.length && <p className="muted">Aucun incident à afficher.</p>}
  </div>;
}

function JournalFilters({ disabled, change }) {
  const [category, setCategory] = useState("");
  const [day, setDay] = useState("");
  return <form className="journal-filter" onSubmit={event => {
    event.preventDefault();
    if (!disabled) change({ category, day, path: [] });
  }}>
    <label>Catégorie
      <select disabled={disabled} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Toutes les catégories</option>
        {categories.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select>
    </label>
    <label>Date à Montréal (facultative)
      <input type="date" min="0001-01-01" max="9999-12-31" disabled={disabled}
        value={day} onChange={event => setDay(event.target.value)} />
    </label>
    <button type="submit" className="button button-primary button-small" disabled={disabled}>Appliquer</button>
    <button type="button" className="button button-outline button-small" disabled={disabled}
      onClick={() => {
        setCategory("");
        setDay("");
        change({ category: "", day: "", path: [] });
      }}>Tout afficher</button>
  </form>;
}

function JournalPage({ owner, query, change, deny }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (owner.aborted) return;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    owner.addEventListener("abort", cancel, { once: true });
    readIncidentJournal(query, controller.signal).then(value => {
      if (!value || controller.signal.aborted || document.hidden) return;
      if (value.kind === "denied") return deny(owner);
      setResult({ owner, query, ...value });
    });
    return () => {
      owner.removeEventListener("abort", cancel);
      cancel();
    };
  }, [owner, query, deny]);
  const { path, category, day } = query;
  const response = result?.query === query && result.owner === owner ? result : null;
  const page = response?.page;
  return <>
    <p>Filtres appliqués · {labels[category] ?? "Toutes les catégories"} · {day || "Toutes les dates"} (Montréal)</p>
    <nav className="shift-buttons" aria-label="Pages du journal interne">
      <button type="button" className="button button-outline button-small" disabled={!response}
        onClick={() => change({ ...query, path: [] })}>{path.length ? "Première page" : "Actualiser le journal"}</button>
      <button type="button" className="button button-outline button-small" disabled={!response || !path.length}
        onClick={() => change({ ...query, path: path.slice(0,-1) })}>Page précédente</button>
      <button type="button" className="button button-outline button-small" disabled={!page?.next_after}
        onClick={() => change({ ...query, path: [...path, page.next_after] })}>Page suivante</button>
    </nav>
    {!response && <p role="status">Consultation du journal…</p>}
    {response && !page && <div>
      <p role="alert" className="form-error">{errors[response.kind]}</p>
      {path.length > 0 && response.kind !== "missing" &&
        <button type="button" className="button button-outline button-small"
          onClick={() => change({ ...query })}>Réessayer sur cette page</button>}
    </div>}
    {page && <><p role="status">Page {path.length + 1} · {page.incidents.length} sur cette page</p>
      <Entries incidents={page.incidents}/></>}
  </>;
}

export default function IncidentJournal({ owner, recent, deny }) {
  const [query, setQuery] = useState(null);
  return <section aria-label="Journal opérationnel">
    <div className="supervision-head incident-head">
      <div><span className="section-kicker">JOURNAL OPÉRATIONNEL</span>
        <h2>{query ? "Historique des incidents" : "Incidents récents"}</h2></div>
      <button type="button" className="button button-outline button-small" disabled={!owner && !query}
        onClick={() => setQuery(query ? null : { category: "", day: "", path: [] })}>
        {query ? "Revenir aux incidents récents" : "Parcourir le journal"}
      </button>
    </div>
    {query && <>
      <p className="muted">Ce journal inclut les incidents déjà associés à un rapport.
        Les filtres ne modifient pas le rapport destiné au client.</p>
      <JournalFilters disabled={!owner} change={setQuery} />
    </>}
    {/* Unmount sensitive entries on every board invalidation. Retain only
        the navigation state while the supervisor session is rechecked. */}
    {owner && (query ? <JournalPage owner={owner} query={query} change={setQuery} deny={deny}/>
      : <Entries incidents={recent}/>)}
  </section>;
}
