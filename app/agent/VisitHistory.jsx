"use client";
import { useEffect, useId, useState } from "react";
import { visitHistoryUrl, validVisitPage } from "../../lib/patrol-history.mjs";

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

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      controller.abort();
      setResult({ query, error: "Le chargement tarde à répondre. Actualisez les passages." });
    }, 15000);
    async function load() {
      const after = query.path.at(-1);
      const url = visitHistoryUrl(query.shiftId, after);
      if (!url) throw new Error();
      const response = await fetch(url, { cache: "no-store", signal });
      const data = await response.json();
      if (signal.aborted) return;
      if (query.shiftId && response.status === 409 && data?.reason === "shift_changed") {
        onShiftChanged();
        return;
      }
      if (!response.ok || !validVisitPage(data, query.shiftId, after, query.path)) {
        setResult({ query, error: response.status === 404
          ? "Page introuvable. Revenez au début du journal." : "Passages indisponibles. Réessayez." });
        return;
      }
      setResult({ query, page: data });
    }
    load().catch(() => {
      if (!signal.aborted) setResult({ query, error: "Impossible de charger les passages. Réessayez." });
    }).finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); controller.abort(); };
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
