"use client";
import { useEffect, useRef, useState } from "react";
import { fetchDirectoryPage, siteSearch } from "../../lib/site-directory.mjs";

export function useSiteDirectory(view, onDenied) {
  const [request, setRequest] = useState({ path: [null], selected: "", search: "" });
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    function finish(value) {
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      if (value?.denied) return onDenied();
      if (value?.page) setResult({ request, page: value.page });
      else setResult({ request, error: value?.missing
        ? "Page indisponible. Revenez au début de la liste des sites."
        : "Sites indisponibles. Actualisez la liste." });
    }
    const timer = setTimeout(() => {
      finish(null);
      controller.abort();
    }, 15000);
    fetchDirectoryPage(view, request, controller.signal).then(finish, () => finish(null));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [view, request, onDenied]);

  const current = result?.request === request ? result : null;
  return {
    page: current?.page, error: current?.error, loading: !current, path: request.path,
    search: request.search,
    navigate: (path, selected = "") => setRequest(latest => ({ ...latest, path, selected })),
    first: (selected = "") => setRequest(latest => ({ ...latest, path: [null], selected })),
    filter: (search, selected = "") => setRequest({ path: [null], selected, search }),
  };
}

export function SiteNavigation({ directory, selected = "", label, busy }) {
  const { path, page, loading, error, navigate, first, search, filter } = directory;
  const field = useRef(null);
  const disabled = busy || loading;
  function apply(event) {
    event.preventDefault();
    if (busy) return;
    const input = field.current;
    const term = input.value.trim() ? siteSearch(input.value) : "";
    input.setCustomValidity(term === null ? "Saisissez un nom ou une ville de 140 caractères au maximum." : "");
    if (!input.reportValidity()) return;
    input.value = term;
    filter(term, selected);
  }
  return <>
    <form role="search" aria-label={label} className="assignment-form" onSubmit={apply}>
      <label>Nom du site ou ville
        <input ref={field} type="search" autoComplete="off" defaultValue={search} disabled={busy}
          onInput={event => event.currentTarget.setCustomValidity("")} />
      </label>
      <button type="submit" className="button button-outline button-small" disabled={busy}>Rechercher</button>
      {search && <button type="button" className="button button-outline button-small" disabled={busy}
        onClick={() => {
          field.current.value = "";
          field.current.setCustomValidity("");
          filter("", selected);
          field.current.focus();
        }}>Effacer la recherche</button>}
    </form>
    {search && <p className="muted" style={{ overflowWrap: "anywhere" }}>Recherche appliquée · {search}</p>}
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
      {loading ? "Consultation des sites…" : search && !page.sites.length && path.length === 1
        ? "Aucun site correspondant dans cette liste."
        : label + " · page " + path.length + " · " + page.sites.length + " sur cette page"}
    </p>}
    {search && page?.selected?.id === selected && !page.sites.some(site => site.id === selected) &&
      <p className="muted">Votre sélection reste disponible en dehors de cette page de résultats.</p>}
  </>;
}

export function siteOptions(page, selected) {
  if (!page) return [];
  const pinned = page.selected;
  if (!pinned || pinned.id !== selected || page.sites.some(item => item.id === selected)) return page.sites;
  return [pinned, ...page.sites];
}
