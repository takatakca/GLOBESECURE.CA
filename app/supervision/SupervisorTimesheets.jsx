"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { timesheetPeriod } from "../../lib/timesheets.mjs";
import { loadTimesheet, submitReview } from "../../lib/timesheet-transport.mjs";
import { prepareTimesheetCsv } from "../../lib/timesheet-export.mjs";
import { reviewDecision, reviewEntries, reviewPage, scopeSupervisorEntries, splitReviewPeriod } from "../../lib/timesheet-review.mjs";
import { PeriodChoices, TimesheetControls, TimesheetSummary } from "../TimesheetControls";

const labels = { approved: "Approuvé", revoked: "Approbation retirée", unreviewed: "Non vérifié" };
const formatter = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "UTC", dateStyle: "medium", timeStyle: "short"
});
const date = value => formatter.format(new Date(value));
const agentLabel = sub => /\s/.test(sub) ? JSON.stringify(sub) : sub;
const unknown = "Décision non confirmée. Consultez le relevé avant de réessayer.";

function download(csv) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  try {
    link.href = url;
    link.download = "globesecure-pointages.csv";
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    // Let the browser take ownership of the download before releasing the URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export default function SupervisorTimesheets() {
  const [initial] = useState(() => timesheetPeriod());
  const [start, setStart] = useState(initial.startDay);
  const [end, setEnd] = useState(initial.endDay);
  const [report, setReport] = useState(null);
  const [ranges, setRanges] = useState([]);
  const [filter, setFilter] = useState("all");
  const [agent, setAgent] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [exportNotice, setExportNotice] = useState("");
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
    setExportNotice("");
    setStart(first);
    setEnd(last);
    if (!keepRanges) setRanges([]);
    setFilter("all");
    setPage(1);
  }

  function offerShorterPeriod(period) {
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
  }

  async function load(period) {
    cancel();
    setReport(null);
    setExportNotice("");
    setError("");
    if (!period) {
      setBusy(null);
      setError("Vérifiez les dates. La période est limitée à 93 jours UTC.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy("load");
    try {
      const response = await loadTimesheet("supervision", period, { signal: controller.signal });
      if (pending.current !== controller) return;
      if (!response || controller.signal.aborted) throw new Error();
      if (response.status === 422) return offerShorterPeriod(period);
      if (response.status !== 200) throw new Error();
      const entries = reviewEntries(response.payload, period);
      if (!entries) throw new Error();
      setReport({ period, entries });
    } catch {
      if (pending.current === controller) setError("Relevé indisponible ou incomplet. Actualisez la période.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  useEffect(() => {
    const interrupt = () => pending.current?.abort();
    window.addEventListener("pagehide", interrupt);
    load(initial);
    return () => {
      window.removeEventListener("pagehide", interrupt);
      cancel();
    };
  }, [initial]);

  const scope = useMemo(() => {
    if (!report || start !== report.period.startDay || end !== report.period.endDay) return null;
    return scopeSupervisorEntries(report.entries, agent);
  }, [report, start, end, agent]);
  const visible = !busy && scope && !scope.missing ? reviewPage(scope.entries, filter, page) : null;

  function selectAgent(value) {
    if (pending.current || !scope || (value && !scope.agents.includes(value))) return;
    setAgent(value);
    setPage(1);
    setReceipt("");
    setExportNotice("");
  }

  async function exportPeriod() {
    if (!visible || pending.current || document.hidden) return;
    const controller = new AbortController();
    pending.current = controller;
    const interrupt = () => { if (document.hidden) controller.abort(); };
    document.addEventListener("visibilitychange", interrupt);
    setBusy("export");
    setExportNotice("");
    setError("");
    try {
      const result = await prepareTimesheetCsv(report, { signal: controller.signal });
      if (pending.current !== controller) return;
      if (!result || controller.signal.aborted || document.hidden) throw new Error();
      if (result.overflow || result.changed) {
        setReport(null);
        if (result.overflow) return offerShorterPeriod(report.period);
        setError("Le relevé a changé. Affichez-le de nouveau et vérifiez les quarts avant d’exporter.");
        return;
      }
      download(result.csv);
      setExportNotice("Téléchargement du CSV demandé pour la période du " + start + " au " + end + " (UTC).");
    } catch {
      if (pending.current === controller) {
        setReport(null);
        setError("Export interrompu ou indisponible. Affichez le relevé avant de réessayer.");
      }
    } finally {
      document.removeEventListener("visibilitychange", interrupt);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  async function decide(row) {
    if (!visible || pending.current || !visible.entries.includes(row)) return;
    const decision = reviewDecision(row);
    const approve = decision.action === "approve";
    const detail = agentLabel(row.agent_sub) + " · " + date(row.started_at) + " — " + date(row.stopped_at) +
      " UTC · " + row.hours.toFixed(2) + " h";
    if (!window.confirm((approve ? "Approuver ces heures ?" : "Retirer cette approbation ?") + "\n" + detail)) return;

    const controller = new AbortController();
    pending.current = controller;
    setBusy("decision");
    setExportNotice("");
    setReport(null);
    setReceipt("");
    setError("");
    try {
      const result = await submitReview(decision, { signal: controller.signal });
      if (pending.current !== controller) return;
      if (result?.conflict) {
        setError("Décision refusée. Un autre changement a pu intervenir. Affichez le relevé et vérifiez la ligne.");
        return;
      }
      if (!result?.confirmed || controller.signal.aborted) throw new Error();
      setReceipt(approve ? "Approbation enregistrée." : "Approbation retirée.");
      await load(report.period);
    } catch {
      if (pending.current === controller) setError(unknown);
    } finally {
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
      <PeriodChoices ranges={ranges} start={start} end={end} disabled={!!busy}
        onSelect={range => selectDates(range.startDay, range.endDay, true)} />
      <label>Du (UTC)<input type="date" required value={start} disabled={busy === "decision"}
        onChange={event => selectDates(event.target.value, end)} /></label>
      <label>Au (UTC)<input type="date" required value={end} disabled={busy === "decision"}
        onChange={event => selectDates(start, event.target.value)} /></label>
      <button className="button button-primary" type="submit" disabled={!!busy}>
        {busy === "decision" ? "Enregistrement…" : busy === "load" ? "Consultation…" : "Afficher le relevé"}
      </button>
      {(visible || busy === "export") && <button type="button" className="button button-outline"
        disabled={busy === "export"} aria-describedby={visible ? "review-csv-scope" : undefined}
        onClick={exportPeriod}>CSV de toute la période · tous les agents</button>}
    </form>
    {receipt && <p role="status">{receipt}</p>}
    {busy === "export" && <p role="status">Vérification de tous les quarts avant téléchargement…</p>}
    {exportNotice && <p role="status">{exportNotice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!busy && !error && !scope && <p role="status">Affichez le relevé pour vérifier la période choisie.</p>}
    {!busy && scope && <div className="assignment-form">
      <label>Agent du relevé
        <select value={scope.missing ? " " : agent} onChange={event => selectAgent(event.target.value)}>
          <option value="">Tous les agents ({scope.agents.length})</option>
          {scope.missing && <option value=" " disabled>Agent absent du relevé</option>}
          {scope.agents.map(sub => <option key={sub} value={sub}>{agentLabel(sub)}</option>)}
        </select>
      </label>
      {agent && <button className="button button-outline" type="button"
        onClick={() => selectAgent("")}>Voir tous les agents</button>}
    </div>}
    {!busy && scope?.missing && <p role="status">L’agent choisi ne figure plus dans ce relevé.
      Choisissez un autre agent ou affichez tous les agents pour poursuivre.</p>}
    {visible && <>
      <TimesheetSummary entries={scope.entries} labels={labels} filter={filter}
        subject={agent ? agentLabel(agent) : "Tous les agents"} />
      <p className="muted" id="review-csv-scope">Le CSV inclut tous les quarts terminés de l’organisation sur la période,
        quels que soient l’agent, l’état ou la page affichés.
        Si un quart ou une décision a changé depuis la consultation, le téléchargement est suspendu.</p>
      <TimesheetControls page={visible} filter={filter} labels={labels} navigation="Pages du relevé de supervision" onPage={setPage}
        onFilter={value => { setFilter(value); setPage(1); }} />
      <div className="data-table-wrap" role="region" aria-label="Quarts de supervision" tabIndex={0}><table className="data-table">
      <caption>Quarts du {start} au {end} inclus, en UTC · <bdi>{agent ? agentLabel(agent) : "Tous les agents"}</bdi> · {labels[filter] ?? "Tous les états"} · page {visible.page}</caption>
      <thead><tr><th>Identité agent</th><th>Début (UTC)</th><th>Fin (UTC)</th><th>Heures</th><th>Validation</th><th>Action</th></tr></thead>
      <tbody>{visible.entries.map(row => <tr key={row.id}>
        <td><bdi>{agentLabel(row.agent_sub)}</bdi></td><td>{date(row.started_at)}</td><td>{date(row.stopped_at)}</td>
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
