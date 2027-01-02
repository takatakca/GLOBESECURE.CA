"use client";

import { useEffect, useId, useState } from "react";
import { validSiteId } from "../../lib/sites.mjs";
import { loadPatrolPoints } from "../../lib/patrol-point-page.mjs";

export default function PatrolPointPicker({ siteId, siteName, busy, revision }) {
  const hint = useId();
  const [history, setHistory] = useState([]);
  const [result, setResult] = useState(null);
  const hasSite = validSiteId(siteId);
  const after = history.at(-1)?.ids.at(-1);

  useEffect(() => {
    if (!hasSite) return;
    let active;
    const scope = {
      siteId, siteName, seenIds: history.flatMap(page => page.ids), before: history.at(-1)?.before,
    };
    function load() {
      active?.abort();
      setResult(null);
      if (document.hidden) return;
      const controller = new AbortController();
      active = controller;
      loadPatrolPoints(scope, controller.signal).then(page => {
        if (controller.signal.aborted) return;
        setResult({ history, siteId, siteName, revision, ...(page ?? { error: true }) });
      });
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      active?.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [history, hasSite, siteId, siteName, revision]);

  // Drop the old options on the navigation render, before the new request starts.
  // The empty required select continues to block native form submission.
  const page = result?.history === history && result.siteId === siteId &&
    result.siteName === siteName && result.revision === revision
    ? result : null;
  const loading = hasSite && !page;
  const points = page?.points ?? [];
  const prompt = !hasSite ? "Choisir d’abord un quart" : loading ? "Chargement des points…"
    : page.error ? "Liste indisponible" : points.length ? "Choisir le point" : "Aucun point actif sur cette page";

  return <div>
    <label>Point du site *
      <select key={after ?? "first"} name="checkpointId" required defaultValue="" aria-describedby={hint}
        aria-busy={loading}>
        <option value="">{prompt}</option>
        {points.map(point => <option key={point.id} value={point.id} data-version={point.version}>
          {point.label}
        </option>)}
      </select>
    </label>
    <small id={hint} role="status" className="muted">
      {hasSite && !loading && !page.error
        ? "Page " + (history.length + 1) + " · " + points.length + (points.length === 1 ? " point actif" : " points actifs")
        : prompt}
    </small>
    {page?.error && <div>
      <p role="alert" className="form-error">Impossible de charger les points de contrôle.</p>
      <button type="button" className="button button-outline button-small" disabled={busy}
        onClick={() => setHistory([...history])}>Réessayer</button>
      {history.length > 0 && <button type="button" className="button button-outline button-small"
        disabled={busy} onClick={() => setHistory([])}>Revenir à la première page</button>}
    </div>}
    {(history.length > 0 || page?.next) && <div role="group" aria-label="Pages des points de contrôle">
      <button type="button" className="button button-outline button-small"
        disabled={busy || loading || history.length === 0}
        onClick={() => setHistory(history.slice(0, -1))}>Page précédente</button>{" "}
      <button type="button" className="button button-outline button-small"
        disabled={busy || loading || !page?.next}
        onClick={() => setHistory([...history, { ids: points.map(point => point.id), before: page.before }])}>Page suivante</button>
    </div>}
  </div>;
}
