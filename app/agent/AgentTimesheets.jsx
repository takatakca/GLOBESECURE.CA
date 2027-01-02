"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { agentTimesheetPeriod, timesheetPeriod } from "../../lib/timesheets.mjs";
import { agentShiftDetail, shorterPeriods } from "../../lib/agent-history.mjs";
import { reviewPage } from "../../lib/timesheet-review.mjs";
import { watchAgentPeriod } from "../../lib/visible-timesheet.mjs";
import { PeriodChoices, TimesheetControls, TimesheetSummary } from "../TimesheetControls";
import styles from "../timesheet-controls.module.css";

const formatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC"
});
const date = value => formatter.format(new Date(value));
const status = { unreviewed: "À vérifier", approved: "Approuvé", revoked: "Approbation retirée" };

function ShiftDetails({ row }) {
  const detail = agentShiftDetail(row);
  if (!detail) return null;
  return <details className={styles.comparison}>
    <summary aria-label={"Détails du quart du " + detail.start.utc + " · référence " + detail.reference}>
      Détails du quart
    </summary>
    <dl>
      <dt>Référence</dt>
      <dd><code className={styles.reference}>{detail.reference}</code></dd>
      <dt>Début à Montréal</dt>
      <dd><time dateTime={detail.start.utc}>{detail.start.montreal}</time></dd>
      <dt>Fin à Montréal</dt>
      <dd><time dateTime={detail.stop.utc}>{detail.stop.montreal}</time></dd>
      <dt>Début UTC</dt>
      <dd><time dateTime={detail.start.utc}>{detail.start.utc}</time></dd>
      <dt>Fin UTC</dt>
      <dd><time dateTime={detail.stop.utc}>{detail.stop.utc}</time></dd>
    </dl>
  </details>;
}

export default function AgentTimesheets() {
  const [initial] = useState(() => agentTimesheetPeriod());
  const [start, setStart] = useState(initial.startDay);
  const [end, setEnd] = useState(initial.endDay);
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState(null);
  const [invalid, setInvalid] = useState(false);
  const [denied, setDenied] = useState(false);
  const [ranges, setRanges] = useState([]);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const bodyRef = useRef(null);

  useLayoutEffect(() => {
    if (!query) return;
    let splitHandled = false;
    return watchAgentPeriod(query, snapshot => {
      if (!snapshot) {
        setResult(null);
        return;
      }
      if (snapshot.denied) {
        setQuery(null);
        setResult(null);
        setRanges([]);
        setFilter("all");
        setPage(1);
        setDenied(true);
        return;
      }
      const outcome = snapshot.value ?? { error: "Historique indisponible ou incomplet. Réessayez la consultation." };
      // A repeat 422 on return must not replace sibling ranges from an earlier split.
      if (outcome.split && !splitHandled) {
        splitHandled = true;
        const now = Date.now();
        setRanges(previous => shorterPeriods(previous, query, now));
      }
      setResult({ query, signal: snapshot.signal, ...outcome });
    }, { flush: flushSync });
  }, [query]);

  function select(first, last, keepRanges = false) {
    setStart(first);
    setEnd(last);
    setQuery(null);
    setResult(null);
    setInvalid(false);
    if (!keepRanges) setRanges([]);
    setFilter("all");
    setPage(1);
  }

  function show(period) {
    setDenied(false);
    setResult(null);
    setInvalid(!period);
    setQuery(period);
    if (period) {
      setStart(period.startDay);
      setEnd(period.endDay);
    }
  }

  // An edit or a repeat request for the same dates invalidates the previous response.
  const visible = query && result?.query === query && !result.signal.aborted ? result : null;
  const rows = visible?.entries ? reviewPage(visible.entries, filter, page) : null;
  const loading = !!query && !visible;
  const error = denied ? "Accès refusé. L’historique est masqué. Utilisez « Afficher mes heures » pour vérifier de nouveau votre accès."
    : invalid ? "Vérifiez la période. Le maximum est de 93 jours UTC." : visible?.error;
  return <section className="assignment-panel">
    <span className="section-kicker">HISTORIQUE DE POINTAGE</span><h2>Mes heures enregistrées</h2>
    <p className="muted">Seuls vos quarts terminés sont affichés. La date de début en UTC détermine la période,
      limitée à 93 jours et 500 quarts. Ces durées ne constituent pas des heures de paie validées.</p>
    <form className="assignment-form" onSubmit={event => {
      event.preventDefault();
      if (!loading) show(start && end ? timesheetPeriod(start, end) : null);
    }}>
      <PeriodChoices ranges={ranges} start={start} end={end} disabled={loading}
        onSelect={range => select(range.startDay, range.endDay, true)} />
      <label>Du (UTC)<input type="date" required value={start} onChange={event => select(event.target.value, end)} /></label>
      <label>Au (UTC)<input type="date" required value={end} onChange={event => select(start, event.target.value)} /></label>
      <button type="submit" className="button button-primary" disabled={loading}>
        {loading ? "Consultation…" : visible ? "Actualiser mes heures" : "Afficher mes heures"}
      </button>
      <button type="button" className="button button-outline" disabled={loading} onClick={() => {
        const recent = agentTimesheetPeriod();
        select(recent.startDay, recent.endDay);
        show(recent);
      }}>
        30 derniers jours
      </button>
    </form>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!error && <p role="status">{loading ? "Chargement des pointages…" : !visible
      ? "Affichez vos heures pour la période choisie."
      : !visible.entries.length ? "Aucun quart terminé dans cette période."
      : "Quarts terminés du " + start + " au " + end + " inclus en UTC (" + visible.entries.length + ")."}</p>}
    {rows && <TimesheetSummary entries={visible.entries} labels={status} filter={filter} />}
    {!!rows?.counts.all && <>
      <TimesheetControls page={rows} entries={visible.entries} bodyRef={bodyRef}
        filter={filter} labels={status} navigation="Pages de mes pointages"
        onPage={setPage} onFilter={value => { setFilter(value); setPage(1); }} />
      <div className="data-table-wrap" role="region" aria-label="Mes quarts terminés" tabIndex={0}>
      <table className="data-table">
        <caption>Mes pointages du {start} au {end} inclus en UTC · {status[filter] ?? "Tous les états"} · page {rows.page}</caption>
        <thead><tr><th>Début (UTC)</th><th>Fin (UTC)</th><th>Heures enregistrées</th><th>Vérification</th></tr></thead>
        <tbody ref={bodyRef} className={styles.shiftRows}>{rows.entries.map(row => <tr key={row.id} tabIndex={-1}>
          <td><time dateTime={row.started_at}>{date(row.started_at)}</time><ShiftDetails row={row}/></td>
          <td><time dateTime={row.stopped_at}>{date(row.stopped_at)}</time></td>
          <td>{row.hours.toFixed(2)} h</td><td>{status[row.review_status]}</td>
        </tr>)}
        {!rows.total && <tr><td colSpan="4">Aucun quart dans cet état pour la période choisie.</td></tr>}
        </tbody>
      </table>
      </div>
    </>}
  </section>;
}
