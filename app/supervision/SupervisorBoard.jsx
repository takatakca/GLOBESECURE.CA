"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readActiveShifts } from "../../lib/supervisor-read.mjs";
import PublishReport from "./PublishReport";
import IncidentJournal from "./IncidentJournal";

const fmt = date => date ? new Date(date).toLocaleString("fr-CA") : "Non disponible";

export default function SupervisorBoard() {
  const [path, setPath] = useState([]);
  const [result, setSnapshot] = useState(null);
  const snapshot = result?.path === path ? result : null;
  // Only the selector's labels and IDs can outlive a valid snapshot.
  const [choices, setChoices] = useState([]);
  const [error, setError] = useState("");
  const request = useRef(null);

  const invalidate = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setSnapshot(null);
  }, []);

  const deny = useCallback(signal => {
    // A late refusal from a previous journal must not retire a newer view.
    if (request.current?.signal !== signal) return;
    invalidate();
    setChoices([]);
    setError("Accès à la supervision refusé. Les quarts et le journal sont masqués.");
  }, [invalidate]);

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
    const { signal } = controller;
    const outcome = await readActiveShifts(path, signal);
    if (!outcome || request.current !== controller || document.hidden) return;
    if (outcome.kind === "denied") return deny(signal);
    if (outcome.kind === "missing") {
      setError("Cette page n’est plus disponible. Revenez aux quarts les plus récents.");
      return;
    }
    if (outcome.kind !== "ready") {
      setError(outcome.kind === "timeout"
        ? "La lecture des quarts a dépassé 15 secondes. Actualisez pour réessayer."
        : "Données indisponibles. Les positions sont masquées. Réessayez.");
      return;
    }
    const { page } = outcome;
    setChoices(page.incidents.map(({ id, category, created_at }) => ({ id, category, created_at })));
    setSnapshot({ ...page, path, signal });
  }, [invalidate, path, deny]);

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
    <IncidentJournal owner={snapshot?.signal} recent={snapshot?.incidents} deny={deny} />
    {/* Preserve the manual draft across reads, but prevent submission without a current view. */}
    <fieldset disabled={!snapshot} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <PublishReport incidents={choices} />
    </fieldset>
  </div>;
}
