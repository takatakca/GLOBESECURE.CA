import { validSiteId, validSiteVersion } from "./sites.mjs";

export const SITE_PAGE_SIZE = 100;

export function directoryParams(params) {
  for (const key of params.keys()) {
    if (!["view", "after", "selected"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const view = params.get("view");
  const after = params.get("after");
  const selected = params.get("selected");
  if (!["all", "active"].includes(view)) return null;
  if (after !== null && !validSiteId(after)) return null;
  if (selected !== null && (view !== "active" || !validSiteId(selected))) return null;
  return { view, after, selected };
}

export function directoryUrl(view, after, selected) {
  const params = new URLSearchParams({ view });
  if (after) params.set("after", after);
  if (selected) params.set("selected", selected);
  return "/api/supervision/sites?" + params;
}

function validSite(item) {
  return validSiteId(item?.id) && typeof item.name === "string" && !!item.name.trim() &&
    typeof item.city === "string" && typeof item.active === "boolean";
}

export function validDirectoryPage(page, view, after, selected) {
  if (!Array.isArray(page?.sites) || page.sites.length > SITE_PAGE_SIZE) return false;
  const seen = new Set([after]);
  for (const site of page.sites) {
    if (!validSite(site) || seen.has(site.id) || (view === "active" && !site.active)) return false;
    if (view === "all" && !validSiteVersion(site.version)) return false;
    seen.add(site.id);
  }
  if (page.next_after !== null && (page.sites.length !== SITE_PAGE_SIZE || page.next_after !== page.sites.at(-1).id)) return false;
  if (page.selected === null) return !selected || !page.sites.some(site => site.id === selected);
  return view === "active" && validSite(page.selected) && page.selected.active && page.selected.id === selected;
}
