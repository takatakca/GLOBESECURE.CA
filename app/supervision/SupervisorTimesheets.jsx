"use client";
import { useEffect, useRef, useState } from "react";
import { timesheetPeriod } from "../../lib/timesheets.mjs";
import { reviewDecision, reviewEntries } from "../../lib/timesheet-review.mjs";

const endpoint = "/api/supervision/timesheets";
const labels = { approved: "Approuvé", revoked: "Approbation retirée", unreviewed: "Non vérifié" };
const formatter = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "UTC", dateStyle: "medium", timeStyle: "short"
});
const date = value => formatter.format(new Date(value));
const unknown = "Décision non confirmée. Consultez le relevé avant de réessayer.";

export default function SupervisorTimesheets() {
  const [initial] = useState(() => timesheetPeriod());
  const [start, setStart] = useState(initial.startDay);
  const [end, setEnd] = useState(initial.endDay);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const pending = useRef(null);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
  }

  function edit(setValue, value) {
    if (busy === "decision") return;
    cancel();
    setBusy(null);
    setReport(null);
    setError("");
    setReceipt("");
    setValue(value);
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
      const response = await fetch(endpoint + "?" + params, { cache: "no-store", signal: controller.signal });
      const payload = await response.json();
      if (pending.current !== controller) return;
      if (response.status === 422) {
        setError("Plus de 2 000 quarts. Réduisez la période pour afficher ou exporter le relevé complet.");
        return;
      }
      const entries = response.ok && reviewEntries(payload, period);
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

  const visible = !busy && report && start === report.period.startDay && end === report.period.endDay;
  async function decide(row) {
    if (!visible || pending.current || !report.entries.includes(row)) return;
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
      <label>Du (UTC)<input type="date" required value={start} disabled={busy === "decision"}
        onChange={event => edit(setStart, event.target.value)} /></label>
      <label>Au (UTC)<input type="date" required value={end} disabled={busy === "decision"}
        onChange={event => edit(setEnd, event.target.value)} /></label>
      <button className="button button-primary" type="submit" disabled={!!busy}>
        {busy === "decision" ? "Enregistrement…" : busy ? "Consultation…" : "Afficher le relevé"}
      </button>
      {visible && <a className="button button-outline"
        href={endpoint + "?" + new URLSearchParams({ start, end, format: "csv" })}>Exporter le CSV ↗</a>}
    </form>
    {receipt && <p role="status">{receipt}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!busy && !error && !visible && <p role="status">Affichez le relevé pour vérifier la période choisie.</p>}
    {visible && <div className="data-table-wrap"><table className="data-table">
      <caption>Quarts du {start} au {end} inclus, en UTC</caption>
      <thead><tr><th>Identité agent</th><th>Début (UTC)</th><th>Fin (UTC)</th><th>Heures</th><th>Validation</th><th>Action</th></tr></thead>
      <tbody>{report.entries.map(row => <tr key={row.id}>
        <td>{row.agent_sub}</td><td>{date(row.started_at)}</td><td>{date(row.stopped_at)}</td>
        <td>{row.hours.toFixed(2)} h</td><td>{labels[row.review_status]}</td>
        <td><button type="button" className="button button-outline button-small" onClick={() => decide(row)}>
          {row.review_status === "approved" ? "Retirer" : "Approuver"}
        </button></td>
      </tr>)}
      {!report.entries.length && <tr><td colSpan="6">Aucun pointage terminé dans cette période.</td></tr>}
      </tbody>
    </table></div>}
  </section>;
}
