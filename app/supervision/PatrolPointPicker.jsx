"use client";

import { useEffect, useId, useState } from "react";
import { validSiteId } from "../../lib/sites.mjs";

export default function PatrolPointPicker({ siteId, busy, revision }) {
  const hint = useId();
  const [cursors, setCursors] = useState([null]);
  const [result, setResult] = useState(null);
  const hasSite = validSiteId(siteId);
  const after = cursors.at(-1);

  useEffect(() => {
    if (!hasSite) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ siteId });
    if (after) params.set("after", after);

    async function load() {
      const response = await fetch("/api/supervision/patrol?" + params, {
        cache: "no-store", credentials: "same-origin", signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const { checkpoints, next_after: next } = await response.json();
      if (!Array.isArray(checkpoints) || !checkpoints.every(point =>
        point?.site_id === siteId && point.active === true && validSiteId(point.id) &&
        typeof point.label === "string" && point.label.trim()
      )) throw new Error();
      if (next !== null && (next !== checkpoints.at(-1)?.id || !validSiteId(next) || cursors.includes(next))) {
        throw new Error();
      }
      const points = checkpoints.map(({ id, label }) => ({ id, label }));
      if (!controller.signal.aborted) setResult({ cursors, siteId, revision, points, next });
    }

    load().catch(() => {
      if (!controller.signal.aborted) setResult({ cursors, siteId, revision, error: true });
    });
    return () => controller.abort();
  }, [after, cursors, hasSite, siteId, revision]);

  // Drop the old options on the navigation render, before the new request starts.
  // The empty required select continues to block native form submission.
  const page = result?.cursors === cursors && result.siteId === siteId && result.revision === revision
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
        {points.map(point => <option key={point.id} value={point.id}>{point.label}</option>)}
      </select>
    </label>
    <small id={hint} role="status" className="muted">
      {hasSite && !loading && !page.error
        ? "Page " + cursors.length + " · " + points.length + (points.length === 1 ? " point actif" : " points actifs")
        : prompt}
    </small>
    {page?.error && <div>
      <p role="alert" className="form-error">Impossible de charger les points de contrôle.</p>
      <button type="button" className="button button-outline button-small" disabled={busy}
        onClick={() => setCursors([...cursors])}>Réessayer</button>
    </div>}
    {(cursors.length > 1 || page?.next) && <div role="group" aria-label="Pages des points de contrôle">
      <button type="button" className="button button-outline button-small"
        disabled={busy || loading || cursors.length === 1}
        onClick={() => setCursors(cursors.slice(0, -1))}>Page précédente</button>{" "}
      <button type="button" className="button button-outline button-small"
        disabled={busy || loading || !page?.next}
        onClick={() => setCursors([...cursors, page.next])}>Page suivante</button>
    </div>}
  </div>;
}
