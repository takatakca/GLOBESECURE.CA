"use client";
import { useEffect, useRef, useState } from "react";
import { timesheetPeriod } from "../../lib/timesheets.mjs";
import { reviewDecision, reviewEntries, reviewPage, splitReviewPeriod } from "../../lib/timesheet-review.mjs";
import styles from "./timesheet-review.module.css";

const endpoint = "/api/supervision/timesheets";
const labels = { approved: "Approuvé", revoked: "Approbation retirée", unreviewed: "Non vérifié" };
const formatter = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "UTC", dateStyle: "medium", timeStyle: "short"
});
const date = value => formatter.format(new Date(value));
const unknown = "Décision non confirmée. Consultez le relevé avant de réessayer.";
const small = "button button-outline button-small";

function ReviewControls({ page, filter, onFilter, onPage }) {
  return <div className={styles.controls}>
    <label>État de validation
      <select value={filter} onChange={event => onFilter(event.target.value)}>
        <option value="all">Tous les états ({page.counts.all})</option>
        {Object.entries(labels).map(([key, label]) =>
          <option key={key} value={key}>{label} ({page.counts[key]})</option>)}
      </select>
    </label>
    <nav aria-label="Pages du relevé de supervision">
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

export default function SupervisorTimesheets() {
  const [initial] = useState(() => timesheetPeriod());
  const [start, setStart] = useState(initial.startDay);
  const [end, setEnd] = useState(initial.endDay);
  const [report, setReport] = useState(null);
  const [ranges, setRanges] = useState([]);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const pending = useRef(null);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
  }

  function selectDates(first, last, keepRanges = false) {
    if (busy === "decision") return;
    cancel();
    setBusy(null);
    setReport(null);
    setError("");
    setReceipt("");
    setStart(first);
    setEnd(last);
    if (!keepRanges) setRanges([]);
    setFilter("all");
    setPage(1);
  }

  async function load(period) {
    cancel();
    setReport(null);
    setError("");
    if (!period) {
      setBusy(null);
      setError("Vérifiez les dates. La période est limitée à 93 jours UTC.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy("load");
    try {
      const params = new URLSearchParams({ start: period.startDay, end: period.endDay });
      const response = await fetch(endpoint + "?" + params, {
        cache: "no-store", signal: controller.signal, mode: "same-origin", redirect: "error"
      });
      if (pending.current !== controller) return;
      if (controller.signal.aborted) throw new Error();
      if (response.status === 422) {
        const parts = splitReviewPeriod(period);
        if (!parts.length) {
          setError("Cette journée dépasse la limite de 2 000 quarts. Aucun relevé partiel ni export ne peut être fourni pour cette journée.");
          return;
        }
        setRanges(previous => {
          const index = previous.findIndex(range => range.startDay === period.startDay && range.endDay === period.endDay);
          return index === -1 ? parts : [...previous.slice(0, index), ...parts, ...previous.slice(index + 1)];
        });
        setError("Plus de 2 000 quarts. Choisissez une période plus courte, puis affichez le relevé.");
        return;
      }
      if (response.status !== 200) throw new Error();
      const payload = await response.json();
      if (pending.current !== controller) return;
      if (controller.signal.aborted) throw new Error();
      const entries = reviewEntries(payload, period);
      if (!entries) throw new Error();
      setReport({ period, entries });
    } catch {
      if (pending.current === controller) setError("Relevé indisponible ou incomplet. Actualisez la période.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  useEffect(() => {
    load(initial);
    return cancel;
  }, [initial]);

  const visible = !busy && report && start === report.period.startDay && end === report.period.endDay
    ? reviewPage(report.entries, filter, page) : null;
  const selectedRange = ranges.find(range => range.startDay === start && range.endDay === end);
  async function decide(row) {
    if (!visible || pending.current || !visible.entries.includes(row)) return;
    const decision = reviewDecision(row);
    const approve = decision.action === "approve";
    const detail = row.agent_sub + " · " + date(row.started_at) + " — " + date(row.stopped_at) +
      " UTC · " + row.hours.toFixed(2) + " h";
    if (!window.confirm((approve ? "Approuver ces heures ?" : "Retirer cette approbation ?") + "\n" + detail)) return;

    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy("decision");
    setReport(null);
    setReceipt("");
    setError("");
    try {
      const { shiftId, action, expectedVersion } = decision;
      const response = await fetch(endpoint + "/approval", {
        method: "POST", credentials: "same-origin", signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shiftId, action, expectedVersion })
      });
      const payload = await response.json();
      if (pending.current !== controller) return;
      if (response.status === 409) {
        setError("Décision refusée. Un autre changement a pu intervenir. Affichez le relevé et vérifiez la ligne.");
        return;
      }
      if (!response.ok || payload?.ok !== true || payload.status !== decision.status) throw new Error();
      setReceipt(approve ? "Approbation enregistrée." : "Approbation retirée.");
      await load(report.period);
    } catch {
      if (pending.current === controller) setError(unknown);
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  return <section className="assignment-panel">
    <span className="section-kicker">POINTAGES / RELEVÉ</span><h2>Heures enregistrées</h2>
    <p className="muted">Le début du quart détermine la période, limitée à 93 jours UTC.
      Le CSV sert à la vérification administrative. Les heures affichées ne constituent pas une paie calculée.</p>
    <form className="assignment-form" onSubmit={event => {
      event.preventDefault();
      if (pending.current) return;
      setReceipt("");
      load(start && end ? timesheetPeriod(start, end) : null);
    }}>
      {!!ranges.length && <label className={styles.ranges}>Périodes plus courtes (UTC, dates incluses)
        <select value={selectedRange?.startDay ?? ""} disabled={!!busy} onChange={event => {
          const range = ranges.find(item => item.startDay === event.target.value);
          if (range) selectDates(range.startDay, range.endDay, true);
        }}>
          <option value="" disabled>Choisir une période</option>
          {ranges.map(range => <option key={range.startDay} value={range.startDay}>
            {range.startDay === range.endDay ? range.startDay : range.startDay + " au " + range.endDay}
          </option>)}
        </select>
      </label>}
      <label>Du (UTC)<input type="date" required value={start} disabled={busy === "decision"}
        onChange={event => selectDates(event.target.value, end)} /></label>
      <label>Au (UTC)<input type="date" required value={end} disabled={busy === "decision"}
        onChange={event => selectDates(start, event.target.value)} /></label>
      <button className="button button-primary" type="submit" disabled={!!busy}>
        {busy === "decision" ? "Enregistrement…" : busy ? "Consultation…" : "Afficher le relevé"}
      </button>
      {visible && <a className="button button-outline" aria-describedby="review-csv-scope"
        href={endpoint + "?" + new URLSearchParams({ start, end, format: "csv" })}>CSV de toute la période ↗</a>}
    </form>
    {receipt && <p role="status">{receipt}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!busy && !error && !visible && <p role="status">Affichez le relevé pour vérifier la période choisie.</p>}
    {visible && <>
      <p className="muted" id="review-csv-scope">Le CSV relit tous les quarts terminés de la période affichée, toutes pages et tous états confondus.</p>
      <ReviewControls page={visible} filter={filter} onPage={setPage}
        onFilter={value => { setFilter(value); setPage(1); }} />
      <div className="data-table-wrap" role="region" aria-label="Quarts de supervision" tabIndex={0}><table className="data-table">
      <caption>Quarts du {start} au {end} inclus, en UTC · {labels[filter] ?? "Tous les états"} · page {visible.page}</caption>
      <thead><tr><th>Identité agent</th><th>Début (UTC)</th><th>Fin (UTC)</th><th>Heures</th><th>Validation</th><th>Action</th></tr></thead>
      <tbody>{visible.entries.map(row => <tr key={row.id}>
        <td>{row.agent_sub}</td><td>{date(row.started_at)}</td><td>{date(row.stopped_at)}</td>
        <td>{row.hours.toFixed(2)} h</td><td>{labels[row.review_status]}</td>
        <td><button type="button" className="button button-outline button-small" onClick={() => decide(row)}>
          {row.review_status === "approved" ? "Retirer" : "Approuver"}
        </button></td>
      </tr>)}
      {!visible.total && <tr><td colSpan="6">{visible.counts.all
        ? "Aucun quart dans cet état pour la période choisie." : "Aucun pointage terminé dans cette période."}</td></tr>}
      </tbody>
    </table></div></>}
  </section>;
}
