import { services } from "./services.mjs";
import { serviceTranslations } from "./service-translations.mjs";
import { officeIdentity } from "./office.mjs";

export const languages = ["fr", "en", "es"];
const roots = { fr: "/services", en: "/en/services", es: "/es/servicios" };
export const siteBase = process.env.NEXT_PUBLIC_SITE_URL || "https://globesecure.ca";

// One source key per service keeps the sector, image and order identical
// while allowing visitors to switch directly to a translated detail page.
const catalogs = new Map(languages.map(lang => [lang, services.map(source => {
  const copy = lang === "fr" ? source : serviceTranslations[lang][source.slug];
  if (!copy) throw new Error("Missing service translation for " + source.slug + " in " + lang);
  return {
    key: source.slug, number: source.number, image: source.image, slug: copy.slug,
    label: copy.label, summary: copy.summary, detail: copy.detail, points: copy.points
  };
})]));

export function catalog(lang) {
  return catalogs.get(lang) ?? [];
}

export function serviceForSlug(lang, slug) {
  return catalog(lang).find(service => service.slug === slug);
}

// Only carry the public catalog key, never the incoming page's search params.
export function serviceContactPath(key = null) {
  if (key === null) return "/contact";
  const service = catalog("fr").find(item => item.key === key);
  if (!service) throw new Error("Unknown service key");
  return "/soumission?" + new URLSearchParams({ service: service.key });
}

export function servicePath(lang, key = null) {
  if (!catalogs.has(lang)) throw new Error("Unknown catalog language");
  if (key === null) return roots[lang];
  const service = catalog(lang).find(item => item.key === key);
  if (!service) throw new Error("Unknown service key");
  return roots[lang] + "/" + service.slug;
}

// The site's quote links always open the quote page. Only a detail page
// provides a service suggestion. General contact links remain separate.
export function serviceNavigation(lang = "fr", key = null) {
  return {
    lang,
    index: servicePath(lang),
    quote: key === null ? "/soumission" : serviceContactPath(key)
  };
}

export function alternates(key = null) {
  const paths = Object.fromEntries(languages.map(lang => [lang, servicePath(lang, key)]));
  return { ...paths, "x-default": paths.fr };
}

export function serviceSitemap(base = siteBase) {
  return [null, ...services.map(service => service.slug)].flatMap(key => {
    const urls = Object.fromEntries(Object.entries(alternates(key)).map(
      ([lang, path]) => [lang, new URL(path, base).href]
    ));
    return languages.map(lang => ({
      url: urls[lang], changeFrequency: "monthly", priority: 0.6, alternates: { languages: urls }
    }));
  });
}

export function serviceSchema(lang, service, base = siteBase) {
  return {
    "@context": "https://schema.org", "@type": "Service",
    name: service.label, serviceType: service.label, description: service.summary,
    url: new URL(servicePath(lang, service.key), base).href,
    image: new URL(service.image, base).href,
    provider: { "@type": "Organization", ...officeIdentity(base) }
  };
}
