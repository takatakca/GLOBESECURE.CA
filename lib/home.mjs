import { languages, siteBase } from "./service-catalog.mjs";
import { frenchHome } from "./home-fr.mjs";
import { englishHome } from "./home-en.mjs";
import { spanishHome } from "./home-es.mjs";

const translations = { fr: frenchHome, en: englishHome, es: spanishHome };
const paths = { fr: "/", en: "/en", es: "/es", "x-default": "/" };
const locales = { fr: "fr_CA", en: "en_CA", es: "es_CA" };

export function homePath(lang) {
  if (!languages.includes(lang)) throw new Error("Unknown homepage language");
  return paths[lang];
}

export function homeCopy(lang) {
  if (!languages.includes(lang)) throw new Error("Unknown homepage language");
  return translations[lang];
}

export function homeMetadata(lang) {
  const { title, description } = homeCopy(lang);
  const canonical = homePath(lang);
  return {
    title: { absolute: title }, description,
    alternates: { canonical, languages: { ...paths } },
    openGraph: {
      type: "website", siteName: "GlobeSecure", url: canonical, locale: locales[lang],
      alternateLocale: languages.filter(other => other !== lang).map(other => locales[other]),
      title, description, images: ["/original-site/globe2.jpeg"],
    },
  };
}

export function homeSitemap(base = siteBase) {
  const urls = Object.fromEntries(Object.entries(paths).map(([lang, path]) => [lang, new URL(path, base).href]));
  return languages.map(lang => ({
    url: urls[lang], changeFrequency: "monthly", priority: 1, alternates: { languages: urls },
  }));
}
