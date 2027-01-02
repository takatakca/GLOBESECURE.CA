import { catalog, languages, servicePath } from "./service-catalog.mjs";
import { montrealSteps } from "./montreal-steps.mjs";

// Keep translations, site metadata and the rest of the guide on the server.
export function comparisonOptions(lang) {
  if (!languages.includes(lang)) throw new Error("Unknown catalog language");
  return catalog(lang).map(({ key, label, summary, points }) => ({
    key, label, summary, points,
    prepare: montrealSteps[key][lang][0],
    href: servicePath(lang, key)
  }));
}

export const comparisonCopy = {
  fr: {
    title: "Comparer deux services",
    prompt: "Choisissez deux services pour comparer leurs activités et voir quoi préparer.",
    example: "Voici un exemple pour les entreprises et les commerces. Les six fiches restent accessibles ci-dessous.",
    labels: ["Premier service", "Deuxième service"],
    scope: "Activités", prepare: "À préparer", detail: "Voir la fiche",
    request: "Préparer ma demande", comparing: "Services comparés"
  },
  en: {
    title: "Compare two services",
    prompt: "Choose two services to compare what they cover and what to prepare.",
    example: "This example compares corporate and retail security. All six services are listed below.",
    labels: ["First service", "Second service"],
    scope: "What’s covered", prepare: "What to prepare", detail: "Explore service",
    request: "Prepare my request", comparing: "Comparing"
  },
  es: {
    title: "Comparar dos servicios",
    prompt: "Elija dos servicios para comparar sus actividades y ver qué datos preparar.",
    example: "Este ejemplo compara la seguridad de empresas y comercios. Puede consultar los seis servicios a continuación.",
    labels: ["Primer servicio", "Segundo servicio"],
    scope: "Actividades", prepare: "Qué preparar", detail: "Ver servicio",
    request: "Preparar mi solicitud", comparing: "Servicios comparados"
  }
};
