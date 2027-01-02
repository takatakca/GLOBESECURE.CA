"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { validReportPeriod } from "../../lib/report-period.mjs";
import { watchReportIndex } from "../../lib/report-index-watch.mjs";
import ReportReader from "./ReportReader";

const firstPage = (term = "", from = "", to = "") => ({ term, from, to, path: [null] });
const button = "button button-outline button-small";
const controls = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 };

export default function ClientReports() {
  const input = useRef(null);
  const start = useRef(null);
  const end = useRef(null);
  const retry = useRef(null);
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState("");
  const [periodError, setPeriodError] = useState("");
  const [query, setQuery] = useState(() => firstPage());
  const [result, setResult] = useState(null);
  const { term, from, to, path } = query;
  // Refreshes also get a new identity, even when the title and cursor are unchanged.
  const current = result?.query === query && !result.signal?.aborted ? result : null;
  const page = current?.page;

  useLayoutEffect(() => watchReportIndex(query, outcome => {
    if (!outcome || outcome.accessDenied) {
      // Remove private titles and any open document before a history
      // snapshot, or as soon as a request reports loss of access.
      flushSync(() => setResult(outcome ? { query, ...outcome } : null));
      if (outcome?.accessDenied && !document.hidden) retry.current?.focus();
      return;
    }
    setResult({ query, ...outcome });
  }), [query]);

  function search(event) {
    event.preventDefault();
    const title = typed.trim().normalize("NFC");
    const malformed = /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(typed);
    if (malformed || [...title].length > 140) {
      setInvalid(malformed ? "Retirez les sauts de ligne ou les caractères non valides." : "Limitez la recherche à 140 caractères.");
      input.current.focus();
      return;
    }
    setInvalid("");
    const first = start.current.value;
    const last = end.current.value;
    if ((first || last) && !validReportPeriod(first, last)) {
      setPeriodError(!first || !last
        ? "Indiquez les deux dates de publication ou laissez les deux champs vides."
        : "Vérifiez les dates. La fin doit être le même jour que le début ou après.");
      (!first || !validReportPeriod(first, first) ? start : end).current.focus();
      return;
    }
    setPeriodError("");
    setQuery(firstPage(title, first, last));
  }
  function clear() {
    setTyped("");
    start.current.value = "";
    end.current.value = "";
    setPeriodError("");
    setInvalid("");
    setQuery(firstPage());
    input.current.focus();
  }

  return <section aria-labelledby="reports-heading">
    <span className="section-kicker">RAPPORTS APPROUVÉS</span>
    <h2 id="reports-heading">Documents publiés</h2>
    <form className="assignment-form report-search" role="search" aria-label="Rapports publiés" onSubmit={search} autoComplete="off">
      <label className="span-2">Rechercher dans les titres
        <input ref={input} type="search" value={typed} autoComplete="off" spellCheck={false}
          aria-invalid={Boolean(invalid)} aria-describedby={invalid ? "report-error" : "report-hint"}
          onChange={event => { setTyped(event.target.value); setInvalid(""); }} />
      </label>
      <label>Date de publication initiale
        <input ref={start} type="date" aria-invalid={Boolean(periodError)}
          aria-describedby={periodError ? "report-period-error" : "report-period-hint"}
          onChange={() => setPeriodError("")} />
      </label>
      <label>Date de publication finale incluse
        <input ref={end} type="date" aria-invalid={Boolean(periodError)}
          aria-describedby={periodError ? "report-period-error" : "report-period-hint"}
          onChange={() => setPeriodError("")} />
      </label>
      <p className="muted span-2" id="report-period-hint">Dates facultatives, en heure de Montréal. Pour un seul jour, indiquez deux fois la même date.</p>
      {periodError && <p id="report-period-error" className="form-error span-2" role="alert">{periodError}</p>}
      <div className="span-2" style={controls}>
        <button className="button button-primary" type="submit">Rechercher</button>
        <button className={button} type="button" onClick={clear}>Effacer les filtres</button>
      </div>
    </form>
    <p id="report-hint" className="muted">Saisissez jusqu’à 140 caractères. La recherche tient compte des accents et ignore les majuscules.</p>
    {invalid && <p id="report-error" className="form-error" role="alert">{invalid}</p>}
    <p style={{ overflowWrap: "anywhere" }} aria-live="polite" aria-atomic="true">
      {term ? <>Titres contenant « <strong>{term}</strong> »</> : "Tous les titres"}
      {from && (from === to ? " · Le " + from : " · Du " + from + " au " + to)}
    </p>
    <nav style={controls} aria-label="Pages des rapports">
      <button className={button} type="button" disabled={!current || path.length === 1} onClick={() => setQuery(firstPage(term, from, to))}>Première page</button>
      <button className={button} type="button" disabled={!current || path.length === 1} onClick={() => setQuery({ ...query, path: path.slice(0, -1) })}>Page précédente</button>
      <span role="status" aria-atomic="true">{!current ? "Chargement des rapports…" : "Page " + path.length}</span>
      <button className={button} type="button" disabled={!page?.next_after} onClick={() => setQuery({ ...query, path: [...path, page.next_after] })}>Page suivante</button>
      <button ref={retry} className={button} type="button" disabled={!current} onClick={() => setQuery({ ...query })}>{current?.error ? "Réessayer" : "Actualiser"}</button>
    </nav>
    {current?.error && <p role="alert" className="form-error">{current.error}</p>}
    <div aria-busy={!current}>
      {!!page?.reports.length && <ReportReader reports={page.reports} pageSignal={current.signal} denyAccess={current.denyAccess} />}
      {page?.reports.length === 0 && <p role="status" className="muted">
        {path.length > 1 ? "Aucun rapport sur cette page." : term || from ? "Aucun rapport ne correspond à ces filtres." : "Aucun rapport publié pour votre organisation."}
      </p>}
    </div>
  </section>;
}
