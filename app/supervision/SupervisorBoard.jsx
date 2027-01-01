"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { visibleReading } from "../../lib/supervision-reading.mjs";
import PublishReport from "./PublishReport";

const fmt = date => date ? new Date(date).toLocaleString("fr-CA") : "Non disponible";

export default function SupervisorBoard() {
  const [snapshot, setSnapshot] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [error, setError] = useState("");
  const request = useRef(null);

  const invalidate = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setSnapshot(null);
  }, []);

  const refresh = useCallback(async () => {
    invalidate();
    if (document.hidden) return;
    setError("");
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/supervision/active", { cache: "no-store", signal: controller.signal });
      if (request.current !== controller) return;
      if (response.status === 401 || response.status === 403) setIncidents([]);
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (request.current !== controller || document.hidden) return;
      if (controller.signal.aborted || !Array.isArray(body?.incidents) || !Array.isArray(body?.shifts) ||
          !Number.isFinite(Date.parse(body.checkedAt))) throw new Error();
      // Only keep the display values. Never reuse a previous location
      // when an agent is still on duty but has withdrawn consent.
      const shifts = body.shifts.map(shift => ({
        id: shift.id, agent: shift.agent_sub.slice(0, 12), started: shift.started_at,
        reading: visibleReading(shift, body.checkedAt)
      }));
      setIncidents(body.incidents);
      setSnapshot({ checkedAt: body.checkedAt, shifts });
    } catch {
      if (request.current === controller) {
        setError("Données indisponibles. Les positions sont masquées. Réessayez.");
      }
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }, [invalidate]);

  useEffect(() => {
    const visibility = () => { if (document.hidden) invalidate(); else refresh(); };
    const restore = event => { if (event.persisted) refresh(); };
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 60000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", restore);
    refresh();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("pageshow", restore);
      request.current?.abort();
      request.current = null;
    };
  }, [refresh, invalidate]);

  const loading = !snapshot && !error;
  return <div className="supervision">
    <div className="supervision-head">
      <div><span className="section-kicker">SITUATION TERRAIN</span><h2>Quarts actifs</h2></div>
      <button type="button" className="button button-outline button-small" onClick={refresh}
        disabled={loading}>{loading ? "Actualisation…" : "Actualiser"}</button>
    </div>
    <p className="muted" role="status">{snapshot
      ? "Consultation du " + fmt(snapshot.checkedAt) + ". Actualisation chaque minute quand cet onglet est affiché."
      : loading ? "Consultation des quarts en cours…" : "Dernière consultation indisponible."}</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="data-table-wrap"><table className="data-table" aria-busy={loading}>
      <thead><tr><th>Agent (identifiant interne)</th><th>Début</th><th>Dernière position reçue</th><th>Horodatage</th></tr></thead>
      <tbody>
        {snapshot?.shifts.map(shift => <tr key={shift.id}>
          <td>{shift.agent}…</td><td>{fmt(shift.started)}</td>
          <td>{shift.reading?.coordinates ?? "Non disponible"}</td><td>{fmt(shift.reading?.time)}</td>
        </tr>)}
        {!snapshot?.shifts.length && <tr><td colSpan="4">
          {loading ? "Chargement…" : error ? "Quarts indisponibles." : "Aucun quart actif déclaré."}
        </td></tr>}
      </tbody>
    </table></div>
    <div className="supervision-head incident-head">
      <div><span className="section-kicker">JOURNAL OPÉRATIONNEL</span><h2>Incidents récents</h2></div>
    </div>
    <div className="incidents-list">
      {snapshot && incidents.map(incident => <article key={incident.id}>
        <span>{incident.category} · {fmt(incident.created_at)}</span><p>{incident.summary}</p>
      </article>)}
      {snapshot && !incidents.length && <p className="muted">Aucun incident enregistré.</p>}
    </div>
    {/* Preserve the manual draft across reads, but prevent submission without a current view. */}
    <fieldset disabled={!snapshot} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <PublishReport incidents={incidents} />
    </fieldset>
  </div>;
}
