import { validSiteId, validSiteVersion } from "./sites.mjs";

export const SITE_PAGE_SIZE = 100;

export function siteSearch(value) {
  if (typeof value !== "string" || /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(value)) return null;
  const search = value.trim().normalize("NFC");
  return search && [...search].length <= 140 ? search : null;
}

export function directoryParams(params, encoded = null) {
  for (const key of params.keys()) {
    if (!["view", "after", "selected"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const view = params.get("view");
  const after = params.get("after");
  const selected = params.get("selected");
  if (!["all", "active"].includes(view)) return null;
  if (after !== null && !validSiteId(after)) return null;
  if (selected !== null && (view !== "active" || !validSiteId(selected))) return null;
  if (encoded === null) return { view, after, selected };
  // The search is sent outside the URL. Reject combined headers and bad
  // escapes rather than silently broadening the supervisor's search.
  if (typeof encoded !== "string" || encoded.length > 140 * 12 ||
      /[^a-zA-Z0-9_.!~*'()%-]/.test(encoded)) return null;
  try {
    const search = siteSearch(decodeURIComponent(encoded));
    return search ? { view, after, selected, search } : null;
  } catch {
    return null;
  }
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

export function validDirectoryPage(page, view, after, selected, search = "") {
  if (!Array.isArray(page?.sites) || page.sites.length > SITE_PAGE_SIZE) return false;
  if (search ? siteSearch(search) !== search || page.search !== search : Object.hasOwn(page, "search")) return false;
  const term = search.toLowerCase();
  const seen = new Set([after]);
  for (const site of page.sites) {
    if (!validSite(site) || seen.has(site.id) || (view === "active" && !site.active)) return false;
    if (view === "all" && !validSiteVersion(site.version)) return false;
    if (term && ![site.name, site.city].some(text => text.normalize("NFC").toLowerCase().includes(term))) return false;
    seen.add(site.id);
  }
  if (page.next_after !== null && (page.sites.length !== SITE_PAGE_SIZE || page.next_after !== page.sites.at(-1).id)) return false;
  if (page.selected === null) return !selected || !page.sites.some(site => site.id === selected);
  const onPage = page.sites.find(site => site.id === selected);
  return view === "active" && validSite(page.selected) && page.selected.active && page.selected.id === selected &&
    (!onPage || (onPage.name === page.selected.name && onPage.city === page.selected.city));
}
