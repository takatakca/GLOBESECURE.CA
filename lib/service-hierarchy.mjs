import { catalog, servicePath, siteBase } from "./service-catalog.mjs";
import { homePath } from "./home.mjs";

const names = {
  fr: { home: "Accueil", title: "Nos services de sécurité", trail: "Fil d’Ariane" },
  en: { home: "Home", title: "Our security services", trail: "Breadcrumbs" },
  es: { home: "Inicio", title: "Nuestros servicios de seguridad", trail: "Ruta de navegación" },
};

export function catalogTitle(lang) {
  if (typeof lang !== "string" || !Object.hasOwn(names, lang)) throw new Error("Unknown catalog language");
  return names[lang].title;
}

export function catalogTrail(lang, key = null, base = siteBase) {
  const index = servicePath(lang);
  const labels = names[lang];
  const steps = [
    { name: labels.home, href: homePath(lang), lang },
    { name: labels.title, href: index, lang },
  ];
  if (key !== null) {
    const href = servicePath(lang, key);
    const service = catalog(lang).find(entry => entry.key === key);
    steps.push({ name: service.label, href, lang });
  }
  const schema = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: steps.map(({ name, href }, index) => ({
      "@type": "ListItem", position: index + 1, name, item: new URL(href, base).href,
    })),
  };
  return { label: labels.trail, steps, schema };
}

export function catalogCollection(lang, base = siteBase) {
  const url = new URL(servicePath(lang), base).href;
  const items = catalog(lang).map((service, index) => ({
    "@type": "ListItem", position: index + 1,
    item: {
      "@type": "Service", name: service.label, description: service.summary,
      url: new URL(servicePath(lang, service.key), base).href,
      image: new URL(service.image, base).href,
    },
  }));
  return {
    "@context": "https://schema.org", "@type": "CollectionPage",
    name: names[lang].title, inLanguage: lang, url,
    mainEntity: { "@type": "ItemList", numberOfItems: items.length, itemListElement: items },
  };
}

// The same serializer protects all inline catalog scripts, including FAQs.
export function inlineSchema(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
