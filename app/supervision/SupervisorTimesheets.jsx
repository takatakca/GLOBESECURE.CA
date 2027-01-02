"use client";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { timesheetPeriod } from "../../lib/timesheets.mjs";
import { submitReview } from "../../lib/timesheet-transport.mjs";
import { watchSupervisorPeriod } from "../../lib/visible-timesheet.mjs";
import { prepareTimesheetCsv } from "../../lib/timesheet-export.mjs";
import { observeReview, reviewMarker, reviewPage, supervisorShiftView, splitReviewPeriod } from "../../lib/timesheet-review.mjs";
import { overlapPage, reviewDetails, reviewAgentLabel as agentLabel, reviewLabels as labels } from "../../lib/timesheet-detail.mjs";
import { PeriodChoices, TimesheetControls, TimesheetSummary } from "../TimesheetControls";
import styles from "../timesheet-controls.module.css";

const observationLabels = {
  unchanged: "La version et l’état sont inchangés au moment de la lecture.",
  matches: "La version suivante présente l’état demandé. Un autre superviseur a pu effectuer la même opération.",
  different: "La version suivante présente un état différent de la demande.",
  later: "Plusieurs changements ont eu lieu depuis votre demande.",
};

function ReviewComparison({ marker, entries, filter, onDismiss }) {
  const seen = entries && observeReview(marker, entries, filter);
  return <section aria-label="Décision non confirmée">
    <p role="alert" className="form-error">Décision non confirmée. Vérifiez le relevé avant de réessayer.
      Aucune décision ne sera renvoyée automatiquement.</p>
    {!seen ? <p>Affichez le relevé de cette période pour comparer le pointage.</p>
      : seen.kind === "missing" ? <p role="status">Quart absent de la sélection relue. Vérifiez les filtres d’état et de chevauchement.</p>
      : seen.kind === "unavailable" ? <p role="status">Comparaison indisponible. Actualisez le relevé.</p>
      : <>
        <code className={styles.reference}>Quart {marker.id}</code>
        <p>Avant la demande · {labels[marker.previous]} · version {marker.version}<br/>
          État demandé · {labels[marker.requested]}<br/>
          À la relecture · {labels[seen.status]} · version {seen.version} · page {seen.page}, ligne {seen.line}</p>
        <p role="status">{observationLabels[seen.kind]} Cette comparaison ne confirme pas la décision.</p>
      </>}
    <button type="button" className="button button-outline button-small" onClick={onDismiss}>
      Fermer la comparaison sans envoyer
    </button>
  </section>;
}

function ShiftComparison({ row, entries }) {
  const [page, setPage] = useState(0);
  const related = useMemo(() => page ? overlapPage(entries, row, page) : null, [entries, row, page]);
  return <details className={styles.comparison} name="timesheet-overlap"
    onToggle={event => setPage(event.currentTarget.open ? 1 : 0)}>
    <summary aria-label={"Comparer les chevauchements du quart " + row.id}>Comparer les chevauchements</summary>
    {page > 0 && (!related?.total ? <p role="alert">Comparaison indisponible. Actualisez le relevé.</p> : <>
      <p>Même agent, tous les états de la période. Seul le quart principal peut être validé ici.</p>
      {related.pages > 1 && <label>Page des chevauchements
        <select className={styles.relatedPage} value={page} onChange={event => setPage(Number(event.target.value))}>
          {Array.from({ length: related.pages }, (_, i) =>
            <option key={i} value={i + 1}>{i + 1} sur {related.pages}</option>)}
        </select>
      </label>}
      <p role="status">{related.total} {related.total === 1 ? "quart lié" : "quarts liés"} · page {related.page} sur {related.pages}</p>
      {related.items.map(item => <div key={item.reference} className={styles.relatedShift}>
        <code className={styles.reference}>{item.reference}</code>
        <dl>
          <dt>Intervalle commun en UTC</dt>
          <dd><time dateTime={item.sharedStart}>{item.sharedStart}</time> → <time dateTime={item.sharedStop}>{item.sharedStop}</time></dd>
          <dt>Début UTC</dt><dd><time dateTime={item.start}>{item.start}</time></dd>
          <dt>Fin UTC</dt><dd><time dateTime={item.stop}>{item.stop}</time></dd>
          <dt>Durée du quart</dt><dd>{item.hours}</dd>
          <dt>Validation</dt><dd>{item.status} · {item.version}</dd>
        </dl>
      </div>)}
    </>)}
  </details>;
}

function ReviewRow({ row, other, entries, decide }) {
  const detail = reviewDetails(row, other);
  if (!detail) return <tr><td colSpan="6">Quart indisponible. Actualisez le relevé.</td></tr>;
  return <tr tabIndex={-1}>
    <td>
      <bdi className={styles.agent}>{detail.agent}</bdi>
      <code className={styles.reference}>{detail.reference}</code>
      {detail.warning && <strong className={styles.overlap}>{detail.warning}</strong>}
      {detail.comparison && <ShiftComparison key={detail.comparison.reference} row={row} entries={entries} />}
    </td>
    <td><time className={styles.instant} dateTime={row.started_at}>{detail.start}</time></td>
    <td><time className={styles.instant} dateTime={row.stopped_at}>{detail.stop}</time></td>
    <td>{detail.hours}</td>
    <td>{detail.status}<br/><span className={styles.version}>{detail.version}</span></td>
    <td><button type="button" className="button button-outline button-small"
      aria-label={detail.actionLabel} onClick={() => decide(row, detail.prompt)}>
      {detail.action}
    </button></td>
  </tr>;
}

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
  const [query, setQuery] = useState(initial);
  const [report, setReport] = useState(null);
  const [ranges, setRanges] = useState([]);
  const [filter, setFilter] = useState("all");
  const [agent, setAgent] = useState("");
  const [overlapsOnly, setOverlapsOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(null);
  const [exportNotice, setExportNotice] = useState("");
  const pending = useRef(null);
  const bodyRef = useRef(null);

  function selectDates(first, last, keepRanges = false) {
    if (busy === "decision") return;
    pending.current = null;
    setQuery(null);
    setBusy(null);
    setReport(null);
    setError("");
    setReceipt("");
    setUnconfirmed(null);
    setExportNotice("");
    setStart(first);
    setEnd(last);
    if (!keepRanges) setRanges([]);
    setFilter("all");
    setPage(1);
  }

  const offerShorterPeriod = useCallback(period => {
    const parts = splitReviewPeriod(period);
    if (!parts.length) {
      setError("Cette journée dépasse la limite de 2 000 quarts. Aucun relevé partiel ni export ne peut être fourni pour cette journée.");
      return;
    }
    setRanges(previous => {
      // Returning to an oversized period may repeat the same 422.
      if (previous.some(range => range.start === parts[0].start && range.until === parts[0].until)) return previous;
      const index = previous.findIndex(range => range.startDay === period.startDay && range.endDay === period.endDay);
      return index === -1 ? parts : [...previous.slice(0, index), ...parts, ...previous.slice(index + 1)];
    });
    setError("Plus de 2 000 quarts. Choisissez une période plus courte, puis affichez le relevé.");
  }, []);

  function load(period) {
    pending.current = null;
    setQuery(period ? { ...period } : null);
    setReport(null);
    setExportNotice("");
    setError("");
    if (!period) {
      setBusy(null);
      setError("Vérifiez les dates. La période est limitée à 93 jours UTC.");
      return;
    }
    setBusy("load");
  }

  useLayoutEffect(() => {
    if (!query) return;
    const stop = watchSupervisorPeriod(query, result => {
      if (!result) {
        const interrupted = pending.current;
        pending.current = null;
        setReport(null);
        setReceipt("");
        setBusy("load");
        setError("");
        setExportNotice(interrupted === "export" ? "Export interrompu. Aucun nouveau téléchargement automatique." : "");
        if (interrupted?.kind === "decision") setUnconfirmed(interrupted.marker);
        return;
      }
      setBusy(null);
      if (result.denied) {
        pending.current = null;
        setQuery(null);
        setReport(null);
        setReceipt("");
        setAgent("");
        setUnconfirmed(null);
        setRanges([]);
        setFilter("all");
        setOverlapsOnly(false);
        setPage(1);
        setExportNotice("");
        setError("Accès refusé. Le relevé est masqué. Utilisez « Afficher le relevé » pour vérifier de nouveau votre accès. Les décisions et les exports ne seront pas relancés.");
        return;
      }
      if (result.overflow) return offerShorterPeriod(query);
      if (result.unavailable) {
        setError("Relevé indisponible ou incomplet. Actualisez la période.");
        return;
      }
      setReport(result);
    }, { flush: flushSync });
    return () => {
      pending.current = null;
      stop();
    };
  }, [query, offerShorterPeriod]);

  const scope = useMemo(() => {
    if (!report || report.signal.aborted || report.period !== query ||
        start !== report.period.startDay || end !== report.period.endDay) return null;
    return supervisorShiftView(report.entries, agent, overlapsOnly);
  }, [report, query, start, end, agent, overlapsOnly]);
  const visible = !busy && scope && !scope.missing ? reviewPage(scope.rows, filter, page) : null;

  function selectAgent(value) {
    if (pending.current || !scope || (value && !scope.agents.includes(value))) return;
    setAgent(value);
    setUnconfirmed(null);
    setPage(1);
    setReceipt("");
    setExportNotice("");
  }

  async function exportPeriod() {
    if (!visible || pending.current || document.hidden || report.signal.aborted) return;
    const { signal } = report;
    pending.current = "export";
    setBusy("export");
    setExportNotice("");
    setError("");
    try {
      const result = await prepareTimesheetCsv(report, { signal });
      if (signal.aborted || pending.current !== "export") return;
      if (result?.denied) return report.denyAccess();
      if (!result || document.hidden) throw new Error();
      if (result.overflow || result.changed) {
        setReport(null);
        if (result.overflow) return offerShorterPeriod(report.period);
        setError("Le relevé a changé. Affichez-le de nouveau et vérifiez les quarts avant d’exporter.");
        return;
      }
      download(result.csv);
      setExportNotice("Téléchargement du CSV demandé pour la période du " + start + " au " + end + " (UTC).");
    } catch {
      if (!signal.aborted && pending.current === "export") {
        setReport(null);
        setError("Export interrompu ou indisponible. Affichez le relevé avant de réessayer.");
      }
    } finally {
      if (!signal.aborted && pending.current === "export") {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  async function decide(row, displayedPrompt) {
    if (!visible || pending.current || document.hidden || report.signal.aborted || !visible.entries.includes(row)) return;
    const detail = reviewDetails(row, scope.overlaps.get(row.id));
    if (!detail || detail.prompt !== displayedPrompt) {
      setReport(null);
      setError("Ce quart ne peut plus être vérifié. Actualisez le relevé avant toute décision.");
      return;
    }
    const { decision, prompt } = detail;
    const approve = decision.action === "approve";
    if (!window.confirm(prompt)) return;

    const { signal } = report;
    if (signal.aborted || document.hidden || pending.current) return;
    const attempt = { kind: "decision", marker: reviewMarker(row) };
    if (!attempt.marker) return;
    pending.current = attempt;
    setBusy("decision");
    setExportNotice("");
    setReport(null);
    setReceipt("");
    setError("");
    try {
      const result = await submitReview(decision, { signal });
      if (signal.aborted || pending.current !== attempt) return;
      if (result?.denied) return report.denyAccess();
      if (result?.conflict) {
        setError("Décision refusée. Un autre changement a pu intervenir. Affichez le relevé et vérifiez la ligne.");
        return;
      }
      if (!result?.confirmed) throw new Error();
      setUnconfirmed(previous => previous?.id === row.id ? null : previous);
      setReceipt(approve ? "Approbation enregistrée." : "Approbation retirée.");
      load(report.period);
    } catch {
      if (!signal.aborted && pending.current === attempt) setUnconfirmed(attempt.marker);
    } finally {
      if (!signal.aborted && pending.current === attempt) {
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
      if (pending.current || busy || document.hidden) return;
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
    {unconfirmed && !busy && <ReviewComparison marker={unconfirmed} entries={scope?.rows}
      filter={filter} onDismiss={() => setUnconfirmed(null)} />}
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
      <TimesheetSummary entries={scope.entries} rows={scope.rows} labels={labels} filter={filter}
        subject={agent ? agentLabel(agent) : "Tous les agents"} overlapsOnly={overlapsOnly} />
      {scope.overlaps.size > 0 && <p role="status">
        <strong>{scope.overlaps.size} quarts à vérifier.</strong> Chaque quart signalé chevauche un autre quart
        du même agent dans ce relevé, tous états et toutes pages confondus. Ouvrez la comparaison pour voir tous les chevauchements de la ligne.
        Les totaux et le CSV comptent chaque quart en entier.
      </p>}
      {(overlapsOnly || scope.overlaps.size > 0) && <label className={styles.overlapFilter}>
        <input type="checkbox" checked={overlapsOnly}
          onChange={event => { setOverlapsOnly(event.target.checked); setPage(1); }} />
        Limiter le tableau aux quarts qui se chevauchent ({scope.overlaps.size})
      </label>}
      <p className="muted" id="review-csv-scope">Le CSV inclut tous les quarts terminés de l’organisation sur la période,
        quels que soient les filtres et la page affichés.
        Si un quart ou une décision a changé depuis la consultation, le téléchargement est suspendu.</p>
      <TimesheetControls key={JSON.stringify([agent, overlapsOnly])} page={visible} entries={scope.rows} bodyRef={bodyRef}
        filter={filter} labels={labels} navigation="Pages du relevé de supervision" onPage={setPage}
        onFilter={value => { setFilter(value); setPage(1); }} />
      <div className="data-table-wrap" role="region" aria-label="Quarts de supervision" tabIndex={0}><table className="data-table">
      <caption>Quarts du {start} au {end} inclus, en UTC · <bdi>{agent ? agentLabel(agent) : "Tous les agents"}</bdi>
        {overlapsOnly && " · Chevauchements uniquement"} · {labels[filter] ?? "Tous les états"} · page {visible.page}</caption>
      <thead><tr><th>Agent et référence du quart</th><th>Début (UTC)</th><th>Fin (UTC)</th><th>Heures</th><th>Validation</th><th>Action</th></tr></thead>
      <tbody ref={bodyRef} className={styles.shiftRows}>{visible.entries.map(row => <ReviewRow key={row.id} row={row}
        entries={scope.entries} other={scope.overlaps.get(row.id)} decide={decide} />)}
      {!visible.total && <tr><td colSpan="6"><span className={styles.empty}>{overlapsOnly
        ? "Aucun chevauchement dans cette sélection. Modifiez l’état ou décochez le filtre des chevauchements."
        : visible.counts.all
        ? "Aucun quart dans cet état pour la période choisie." : "Aucun pointage terminé dans cette période."}</span></td></tr>}
      </tbody>
    </table></div></>}
  </section>;
}
