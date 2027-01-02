import styles from "./timesheet-controls.module.css";

const small = "button button-outline button-small";

export function TimesheetControls({ page, filter, labels, navigation, onFilter, onPage }) {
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
