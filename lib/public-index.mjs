import { homeCopy, homePath } from "./home.mjs";
import { guideCopy, guidePath } from "./montreal-guide.mjs";
import { catalog, languages, servicePath, siteBase } from "./service-catalog.mjs";
import { catalogTitle } from "./service-hierarchy.mjs";

// This list is shared with the XML sitemap. Neither index enumerates app
// routes, so adding a private page cannot inadvertently publish its URL.
export const practicalPages = [
  { path: "/carrieres", title: "Carrières" },
  { path: "/contact", title: "Contacter GlobeSecure" },
  { path: "/soumission", title: "Demander une soumission" },
  { path: "/confidentialite", title: "Confidentialité" },
];

const names = { fr: "Français", en: "English", es: "Español" };

function plain(value) {
  return value.replace(/\s+/gu, " ").trim().replace(/[\\[\]<>]/gu, "\\$&");
}

export function publicIndex(base = siteBase) {
  const url = new URL(base);
  if (!["https:", "http:"].includes(url.protocol) || url.href !== url.origin + "/") {
    throw new Error("Expected a public site origin");
  }

  function link(path, title, description) {
    const target = new URL(path, url.origin);
    if (target.origin !== url.origin || target.pathname !== path || /[?#()]/u.test(path)) {
      throw new Error("Expected a canonical public path");
    }
    return "- [" + plain(title) + "](" + target.href + ")" + (description ? " — " + plain(description) : "");
  }

  const lines = ["# GlobeSecure", "", "> " + plain(homeCopy("fr").description)];
  for (const lang of languages) {
    const home = homeCopy(lang);
    const guide = guideCopy(lang);
    lines.push("", "## " + names[lang], "",
      link(homePath(lang), home.title, lang === "fr" ? null : home.description),
      link(servicePath(lang), catalogTitle(lang)),
      ...catalog(lang).map(service => link(servicePath(lang, service.key), service.label, service.summary)),
      link(guidePath(lang), guide.title, guide.intro));
  }
  lines.push("", "## Pages pratiques en français", "",
    ...practicalPages.map(page => link(page.path, page.title)));
  return lines.join("\n") + "\n";
}
