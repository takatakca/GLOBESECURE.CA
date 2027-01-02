import { catalog, languages, serviceContactPath, servicePath, siteBase } from "./service-catalog.mjs";
import { montrealSteps } from "./montreal-steps.mjs";

const paths = { fr: "/montreal", en: "/en/montreal", es: "/es/montreal", "x-default": "/montreal" };
const labels = {
  fr: {
    locale: "fr_CA", title: "Préparer une demande de sécurité à Montréal",
    intro: "Choisissez votre secteur et cochez les points que vous avez déjà précisés. La disponibilité et les horaires restent à confirmer pour chaque mandat.",
    privacy: "Les cases servent d’aide-mémoire sur cette page. Seul le type de service accompagne le lien de soumission. Gardez les noms, codes et plans hors de votre demande.",
    open: "Préparer un mandat à Montréal", choose: "Choisir un secteur", back: "Retour aux secteurs",
    checklist: "Points à préparer", progress: "Points vérifiés", details: "Voir le service", quote: "Demander une soumission",
    hours: "Heures de bureau publiées du lundi au vendredi, de 8 h à 18 h.",
  },
  en: {
    locale: "en_CA", title: "Plan a security request in Montréal",
    intro: "Choose a sector and check off the details you have worked out. Availability and hours need to be confirmed for each assignment.",
    privacy: "The checkboxes are a reminder for this page. Only the service type goes to the quote page. Leave names, codes and site plans out of your request.",
    open: "Plan a Montréal assignment", choose: "Choose a sector", back: "Back to sectors",
    checklist: "Details to prepare", progress: "Items checked", details: "Explore service", quote: "Request a quote (in French)",
    hours: "Published office hours are Monday to Friday, 8 a.m. to 6 p.m.",
  },
  es: {
    locale: "es_CA", title: "Prepare su solicitud de seguridad en Montréal",
    intro: "Elija un sector y marque los puntos que ya ha definido. La disponibilidad y los horarios deben confirmarse para cada servicio.",
    privacy: "Las casillas sirven de recordatorio en esta página. Solo el tipo de servicio pasa a la página de presupuesto. Omita nombres, códigos y planos de las instalaciones.",
    open: "Planificar un servicio en Montréal", choose: "Elegir un sector", back: "Volver a los sectores",
    checklist: "Datos que conviene preparar", progress: "Puntos revisados", details: "Ver servicio", quote: "Pedir presupuesto (en francés)",
    hours: "El horario de oficina publicado es de lunes a viernes, de 8 a 18 h.",
  },
};

export function guidePath(lang) {
  if (!languages.includes(lang)) throw new Error("Unknown guide language");
  return paths[lang];
}

export function guideCopy(lang) {
  if (!languages.includes(lang)) throw new Error("Unknown guide language");
  return labels[lang];
}

export function guideEntries(lang) {
  if (!languages.includes(lang)) throw new Error("Unknown guide language");
  return catalog(lang).map(({ key, number, label }) => ({
    key, number, title: label, steps: montrealSteps[key][lang],
    href: servicePath(lang, key), quote: serviceContactPath(key),
  }));
}

export function guideMetadata(lang) {
  const { title, intro: description, locale } = guideCopy(lang);
  const canonical = guidePath(lang);
  return {
    title, description, alternates: { canonical, languages: { ...paths } },
    openGraph: {
      type: "website", siteName: "GlobeSecure", url: canonical, locale, title, description,
      alternateLocale: languages.filter(other => other !== lang).map(other => labels[other].locale),
    },
  };
}

export function guideSitemap(base = siteBase) {
  const urls = Object.fromEntries(Object.entries(paths).map(([lang, path]) => [lang, new URL(path, base).href]));
  return languages.map(lang => ({
    url: urls[lang], changeFrequency: "monthly", priority: 0.6, alternates: { languages: urls },
  }));
}

export function guideSchema(lang, base = siteBase) {
  const entries = guideEntries(lang);
  return {
    "@context": "https://schema.org", "@type": "CollectionPage", name: guideCopy(lang).title,
    inLanguage: lang, url: new URL(guidePath(lang), base).href,
    mainEntity: {
      "@type": "ItemList", numberOfItems: entries.length,
      itemListElement: entries.map(({ title, href }, index) => ({
        "@type": "ListItem", position: index + 1, name: title, url: new URL(href, base).href,
      })),
    },
  };
}
