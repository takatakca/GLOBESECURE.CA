"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { activeShiftSnapshot } from "../../lib/active-shifts.mjs";
import PublishReport from "./PublishReport";

const fmt = date => date ? new Date(date).toLocaleString("fr-CA") : "Non disponible";

export default function SupervisorBoard() {
  const [path, setPath] = useState([]);
  const [result, setSnapshot] = useState(null);
  const snapshot = result?.path === path ? result : null;
  const [incidents, setIncidents] = useState([]);
  const [error, setError] = useState("");
  const request = useRef(null);

  const invalidate = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setSnapshot(null);
  }, []);

  function navigate(nextPath) {
    invalidate();
    setError("");
    setPath(nextPath);
  }

  const refresh = useCallback(async () => {
    invalidate();
    if (document.hidden) return;
    setError("");
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const query = path.length ? "?" + new URLSearchParams({ after: path.at(-1) }) : "";
      const response = await fetch("/api/supervision/active" + query, { cache: "no-store", signal: controller.signal });
      if (request.current !== controller) return;
      if (response.status === 401 || response.status === 403) setIncidents([]);
      if (response.status === 404 && path.length) {
        setError("Cette page n’est plus disponible. Revenez aux quarts les plus récents.");
        return;
      }
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (request.current !== controller || document.hidden) return;
      const page = activeShiftSnapshot(body, path);
      if (controller.signal.aborted || !page) throw new Error();
      setIncidents(body.incidents);
      setSnapshot({ ...page, path });
    } catch {
      if (request.current === controller) {
        setError("Données indisponibles. Les positions sont masquées. Réessayez.");
      }
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }, [invalidate, path]);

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
    <nav className="shift-buttons" aria-label="Pages des quarts actifs">
      <button type="button" className="button button-outline button-small" disabled={loading || !path.length}
        onClick={() => navigate([])}>Quarts les plus récents</button>
      <button type="button" className="button button-outline button-small" disabled={loading || !path.length}
        onClick={() => navigate(path.slice(0, -1))}>Page précédente</button>
      <button type="button" className="button button-outline button-small" disabled={!snapshot?.next}
        onClick={() => navigate([...path, snapshot.next])}>Page suivante</button>
    </nav>
    {snapshot && <p role="status">Page {path.length + 1} · {snapshot.shifts.length} sur cette page
      {path.length > 0 && " · Revenez au début pour voir les nouveaux quarts."}</p>}
    <div className="data-table-wrap"><table className="data-table" aria-busy={loading}>
      <thead><tr><th>Agent (identifiant interne)</th><th>Début</th><th>Dernière position reçue</th><th>Horodatage</th></tr></thead>
      <tbody>
        {snapshot?.shifts.map(shift => <tr key={shift.id}>
          <td>{shift.agent}…</td><td>{fmt(shift.started)}</td>
          <td>{shift.reading?.coordinates ?? "Non disponible"}</td><td>{fmt(shift.reading?.time)}</td>
        </tr>)}
        {!snapshot?.shifts.length && <tr><td colSpan="4">
          {loading ? "Chargement…" : error ? "Quarts indisponibles." :
            path.length ? "Aucun autre quart actif sur cette page." : "Aucun quart actif déclaré."}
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
