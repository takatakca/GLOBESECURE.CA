"use client";
import { useId, useLayoutEffect, useState } from "react";
import { validVisitPage } from "../../lib/patrol-history.mjs";
import { patrolExchange } from "../../lib/patrol-exchange.mjs";
import { onPatrolSuspend } from "../../lib/patrol-suspension.mjs";

const button = "button button-outline button-small";
const first = shiftId => ({ shiftId, path: [null] });

// Remount for a new shift or receipt. A failed scoped read never silently
// replaces the current shift with older visits from this agent's account.
export default function VisitHistory({ shiftId, onShiftChanged }) {
  const [query, setQuery] = useState(() => shiftId ? first(shiftId) : null);
  const [result, setResult] = useState(null);
  const heading = useId();
  const list = useId();
  const current = query && result?.query === query ? result : null;
  const page = current?.page;

  useLayoutEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const { signal } = controller;
    const detach = onPatrolSuspend(() => {
      controller.abort();
      setResult(null);
      setQuery(null);
    });
    async function load() {
      const after = query.path.at(-1);
      const response = await patrolExchange("history", { shiftId: query.shiftId, after }, { signal });
      if (signal.aborted || document.hidden) return;
      const { status, data } = response ?? {};
      if (query.shiftId && status === 409 && data?.reason === "shift_changed") {
        onShiftChanged();
        return;
      }
      if (status !== 200 || !validVisitPage(data, query.shiftId, after, query.path)) {
        setResult({ query, error: status === 404
          ? "Page introuvable. Revenez au début du journal." : "Passages indisponibles. Réessayez." });
        return;
      }
      setResult({ query, page: data });
    }
    load().catch(() => {
      if (!signal.aborted) setResult({ query, error: "Impossible de charger les passages. Réessayez." });
    });
    return () => { detach(); controller.abort(); };
  }, [query, onShiftChanged]);

  if (!query) return <div className="shift-buttons">
    <button type="button" className={button} onClick={() => setQuery(first(null))}>
      Voir mes 50 derniers passages, tous quarts confondus
    </button>
  </div>;
  const { path } = query;
  const scoped = !!query.shiftId;
  return <section aria-labelledby={heading}>
    <h3 id={heading} tabIndex={-1}>{scoped ? "Passages de mon quart vérifié" : "Mes 50 derniers passages, tous quarts confondus"}</h3>
    {!scoped && <p className="muted">Cette liste peut inclure des quarts terminés. Vérifiez votre quart pour isoler les passages en cours.</p>}
    <div className="shift-buttons">
      {shiftId && <button type="button" className={button} aria-controls={list}
        onClick={() => setQuery(first(scoped ? null : shiftId))}>
        {scoped ? "Voir les 50 derniers, tous quarts confondus" : "Revenir au quart vérifié"}
      </button>}
      <button type="button" className={button} disabled={!current} aria-controls={list}
        onClick={() => setQuery({ ...query })}>Actualiser les passages</button>
    </div>
    {scoped && <nav aria-label="Pages des passages du quart" className="shift-buttons">
      <button type="button" className={button} disabled={path.length === 1} aria-controls={list}
        onClick={() => setQuery(first(shiftId))}>Première page</button>
      <button type="button" className={button} disabled={path.length === 1} aria-controls={list}
        onClick={() => setQuery({ ...query, path: path.slice(0, -1) })}>Page précédente</button>
      <button type="button" className={button} disabled={!page?.next_after} aria-controls={list}
        onClick={() => setQuery({ ...query, path: [...path, page.next_after] })}>Page suivante</button>
    </nav>}
    <p role="status" aria-atomic="true">{!current ? "Chargement des passages…" :
      page && <>{scoped && "Page " + path.length + " · "}{page.visits.length} passage{page.visits.length === 1 ? "" : "s"}</>}</p>
    {current?.error && <p role="alert" className="form-error">{current.error}</p>}
    <div className="assignment-list" id={list} aria-busy={!current}>
      {page?.visits.map(item => <article key={item.id}>
        <span className="section-kicker">ENREGISTRÉ</span>
        <h3>{item.label}</h3>
        <p>{item.site_name} · <time dateTime={item.visited_at}>{new Date(item.visited_at).toLocaleString("fr-CA")}</time></p>
      </article>)}
      {page?.visits.length === 0 && <p className="muted">{path.length > 1 ? "Aucun passage sur cette page." :
        scoped ? "Aucun passage enregistré sur ce quart." : "Aucun passage enregistré pour votre compte."}</p>}
    </div>
    {page?.visits.length > 0 && <a className="text-link" href={"#" + heading}>Retour au début des passages ↑</a>}
  </section>;
}
