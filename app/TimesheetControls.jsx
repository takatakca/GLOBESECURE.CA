import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { findShiftPage, timesheetTotals } from "../lib/timesheet-review.mjs";
import styles from "./timesheet-controls.module.css";

const small = "button button-outline button-small";
const hours = new Intl.NumberFormat("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function TimesheetSummary({ entries, labels, filter, subject, overlapsOnly = false }) {
  const totals = useMemo(() => timesheetTotals(entries), [entries]);
  if (!totals) return <p role="alert" className="form-error">Total indisponible. Actualisez le relevé.</p>;
  return <section className={styles.summary} aria-label="Heures enregistrées sur la période">
    <h3>Heures de la période{subject && <> · <bdi>{subject}</bdi></>}</h3>
    <p className="muted">Somme des heures arrondies par quart, toutes pages confondues.
      {overlapsOnly && " Ces totaux incluent aussi les quarts sans chevauchement."}</p>
    <dl>
      {Object.entries(totals).map(([key, units]) =>
        <div key={key} aria-current={filter === key ? "true" : undefined}>
          <dt>{key === "all" ? "Tous les états" : labels[key]}</dt>
          <dd>{hours.format(units / 100)} h</dd>
        </div>)}
    </dl>
    {filter !== "all" && <p role="status" aria-atomic="true">
      Filtre actif · {labels[filter]} · {hours.format(totals[filter] / 100)} h sur toutes les pages.
    </p>}
  </section>;
}

const referenceErrors = {
  invalid: "Saisissez la référence complète du quart, avec les tirets.",
  missing: "Aucun quart correspondant dans la période et les filtres affichés.",
  unavailable: "Recherche indisponible. Actualisez le relevé.",
};

function ShiftFinder({ entries, page, filter, bodyRef, onPage }) {
  const field = useRef(null);
  const pending = useRef(null);
  const [result, setResult] = useState(null);
  function locate(event) {
    event.preventDefault();
    if (document.hidden) return;
    const match = findShiftPage(entries, filter, field.current.value);
    pending.current = match.kind === "found" ? match : null;
    setResult(match);
    if (match.kind === "found") onPage(match.page);
  }
  // A jump is consumed once, after React commits the requested page.
  // Focus the row itself, never its decision button.
  useLayoutEffect(() => {
    const target = pending.current;
    pending.current = null;
    if (!target || target !== result || document.hidden || page.page !== target.page ||
        page.entries[target.index] !== target.row) return;
    bodyRef.current?.rows[target.index]?.focus();
  }, [result, page, bodyRef]);
  return <form className={styles.finder} onSubmit={locate} role="search" aria-label="Retrouver un pointage">
    <label>Référence complète du quart
      <input type="search" ref={field} required autoComplete="off" spellCheck={false}
        onChange={() => setResult(null)}/>
    </label>
    <button className={small} type="submit">Aller au quart</button>
    <p role="status" aria-atomic="true">
      {!result ? "Recherche dans les pages de la sélection affichée."
        : result.kind !== "found" ? referenceErrors[result.kind]
        : "Quart trouvé à la page " + result.page + ", ligne " + (result.index + 1) + "."}
    </p>
  </form>;
}

export function TimesheetControls({ page, entries, bodyRef, filter, labels, navigation, onFilter, onPage }) {
  return <div className={styles.controls}>
    <label>État de validation
      <select value={filter} onChange={event => onFilter(event.target.value)}>
        <option value="all">Tous les états ({page.counts.all})</option>
        {Object.entries(labels).map(([key, label]) =>
          <option key={key} value={key}>{label} ({page.counts[key]})</option>)}
      </select>
    </label>
    <nav aria-label={navigation}>
      <button type="button" className={small} disabled={page.page === 1} onClick={() => onPage(1)}>Début</button>
      <button type="button" className={small} disabled={page.page === 1} onClick={() => onPage(page.page - 1)}>Précédente</button>
      <span role="status" aria-atomic="true">
        Page {page.page} sur {page.pages} · {page.total} {page.total === 1 ? "quart" : "quarts"}
      </span>
      <button type="button" className={small} disabled={page.page === page.pages} onClick={() => onPage(page.page + 1)}>Suivante</button>
      <button type="button" className={small} disabled={page.page === page.pages} onClick={() => onPage(page.pages)}>Fin</button>
    </nav>
    <ShiftFinder key={filter} entries={entries} bodyRef={bodyRef} filter={filter} page={page} onPage={onPage}/>
  </div>;
}

export function PeriodChoices({ ranges, start, end, disabled, onSelect }) {
  if (!ranges.length) return null;
  const selected = ranges.find(range => range.startDay === start && range.endDay === end);
  return <label className={styles.ranges}>Périodes plus courtes (UTC, dates incluses)
    <select value={selected?.startDay ?? ""} disabled={disabled} onChange={event => {
      const range = ranges.find(item => item.startDay === event.target.value);
      if (range) onSelect(range);
    }}>
      <option value="" disabled>Choisir une période</option>
      {ranges.map(range => <option key={range.startDay} value={range.startDay}>
        {range.startDay === range.endDay ? range.startDay : range.startDay + " au " + range.endDay}
      </option>)}
    </select>
  </label>;
}
