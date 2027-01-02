"use client";

import { useEffect, useId, useState } from "react";
import { loadPatrolVisits } from "../../lib/patrol-visit-page.mjs";

const button = "button button-outline button-small";
const format = new Intl.DateTimeFormat("fr-CA", { dateStyle: "medium", timeStyle: "medium" });
const first = (siteId = "", name = "") => ({ siteId, name, path: [] });

export default function PatrolVisitHistory({ sites, siteError, onDenied }) {
  const heading = useId();
  const list = useId();
  const [query, setQuery] = useState(() => first());
  const [result, setResult] = useState(null);
  const { siteId, name, path } = query;
  const current = result?.query === query ? result : null;
  const page = current?.page;

  useEffect(() => {
    let active;
    function refresh() {
      active?.abort();
      setResult(null);
      if (document.hidden) return;
      const controller = new AbortController();
      active = controller;
      const scope = {
        siteId: query.siteId, seenIds: query.path.flatMap(item => item.ids), before: query.path.at(-1)?.before,
      };
      loadPatrolVisits(scope, controller.signal).then(response => {
        if (controller.signal.aborted) return;
        if (response.kind === "denied") return onDenied();
        if (response.kind === "ready") setResult({ query, page: response.page });
        else setResult({ query, error: response.kind === "stale" && query.path.length
          ? "Page expirée. Revenez à la première page des passages."
          : "Lecture des passages impossible. Actualisez les passages pour réessayer." });
      });
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active?.abort();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [query, onDenied]);

  // Keep the chosen site through a directory refresh. When that directory
  // is unavailable, each visible page can still supply its own site choices.
  const options = new Map(sites.map(site => [site.id, site.name + (site.active ? "" : " (inactif)")]));
  for (const row of page?.visits || []) {
    if (!options.has(row.site_id)) options.set(row.site_id, row.site_name);
  }
  if (siteId && !options.has(siteId)) options.set(siteId, name);

  return <section aria-labelledby={heading}>
    <h3 id={heading} tabIndex={-1}>Passages enregistrés</h3>
    <p className="muted">Les passages restent visibles après la désactivation d’un site ou d’un point.</p>
    <div className="assignment-form">
      <label>Filtrer les passages par site
        <select value={siteId} aria-controls={list} onChange={event => {
          const id = event.target.value;
          setQuery(first(id, options.get(id)));
        }}>
          <option value="">Tous les sites</option>
          {[...options].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <button type="button" className={button} aria-controls={list} disabled={!current}
        onClick={() => setQuery({ ...query })}>Actualiser les passages</button>
    </div>
    {siteError && <p className="muted">Répertoire indisponible. Seuls les sites de cette page et le site choisi figurent dans le filtre.</p>}
    <nav aria-label="Pages des passages" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 20 }}>
      <button className={button} type="button" aria-controls={list} disabled={!path.length}
        onClick={() => setQuery(first(siteId, name))}>Première page</button>
      <button className={button} type="button" aria-controls={list} disabled={!path.length}
        onClick={() => setQuery({ ...query, path: path.slice(0, -1) })}>Page précédente</button>
      <span role="status" aria-atomic="true">{!current ? "Chargement des passages…" :
        "Page " + (path.length + 1) + (page ? " · " + page.visits.length + (page.visits.length === 1 ? " passage" : " passages") : "")}</span>
      <button className={button} type="button" aria-controls={list} disabled={!page?.next_after}
        onClick={() => setQuery({ ...query, path: [...path, {
          ids: page.visits.map(visit => visit.id), before: page.visits.at(-1).visited_at,
        }] })}>Page suivante</button>
    </nav>
    {current?.error && <p role="alert" className="form-error">{current.error}</p>}
    <div id={list} className="assignment-list" aria-busy={!current}>
      {page?.visits.map(item => <article key={item.id}>
        <strong>{item.label}</strong><p>{item.site_name}</p><p>Agent TAKATAK · {item.agent_sub}</p>
        <time dateTime={item.visited_at}>{format.format(new Date(item.visited_at))}</time>
      </article>)}
      {page?.visits.length === 0 && <p role="status" className="muted">
        {path.length ? "Aucun passage sur cette page." : siteId ? "Aucun passage pour ce site." : "Aucun passage enregistré pour votre organisation."}
      </p>}
    </div>
    {page?.visits.length > 0 && <a className="text-link" href={"#" + heading}>Retour aux filtres des passages ↑</a>}
  </section>;
}
