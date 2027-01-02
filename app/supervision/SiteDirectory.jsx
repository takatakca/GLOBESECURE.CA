"use client";
import { useEffect, useState } from "react";
import { directoryUrl, validDirectoryPage } from "../../lib/site-directory.mjs";

export function useSiteDirectory(view) {
  const [request, setRequest] = useState({ path: [null], selected: "" });
  const [result, setResult] = useState(null);
  useEffect(() => {
    const { path, selected } = request;
    const after = path.at(-1);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let current = true;
    async function load() {
      const response = await fetch(directoryUrl(view, after, selected), {
        cache: "no-store", signal: controller.signal
      });
      if (response.status === 404) {
        if (current) setResult({ request, error: "Page indisponible. Revenez au début de la liste des sites." });
        return;
      }
      if (!response.ok) throw new Error();
      const page = await response.json();
      if (!validDirectoryPage(page, view, after, selected)) throw new Error();
      if (current) setResult({ request, page });
    }
    load().catch(() => {
      if (current) setResult({ request, error: "Sites indisponibles. Actualisez la liste." });
    }).finally(() => clearTimeout(timer));
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [view, request]);

  const current = result?.request === request ? result : null;
  return {
    page: current?.page, error: current?.error, loading: !current, path: request.path,
    navigate: (path, selected = "") => setRequest({ path, selected }),
    first: (selected = "") => setRequest({ path: [null], selected })
  };
}

export function SiteNavigation({ directory, selected = "", label, busy }) {
  const { path, page, loading, error, navigate, first } = directory;
  const disabled = busy || loading;
  return <>
    <nav className="shift-buttons" aria-label={label}>
      <button type="button" className="button button-outline button-small" disabled={disabled}
        onClick={() => navigate(path, selected)}>Actualiser</button>
      {path.length > 1 && <button type="button" className="button button-outline button-small" disabled={disabled}
        onClick={() => first(selected)}>Premiers sites</button>}
      <button type="button" className="button button-outline button-small" disabled={disabled || path.length === 1}
        onClick={() => navigate(path.slice(0, -1), selected)}>Sites précédents</button>
      <button type="button" className="button button-outline button-small" disabled={disabled || !page?.next_after}
        onClick={() => navigate([...path, page.next_after], selected)}>Sites suivants</button>
    </nav>
    {error ? <p role="alert" className="form-error">{error}</p> : <p role="status">
      {loading ? "Consultation des sites…" : label + " · page " + path.length + " · " + page.sites.length + " sur cette page"}
    </p>}
  </>;
}

export function siteOptions(page, selected) {
  if (!page) return [];
  const pinned = page.selected;
  if (!pinned || pinned.id !== selected || page.sites.some(item => item.id === selected)) return page.sites;
  return [pinned, ...page.sites];
}
