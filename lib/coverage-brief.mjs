import { coverageHours, estimateSchedule } from "./coverage-estimate.mjs";

const wording = {
  fr: {
    intro: "Voici mes estimations pour les horaires à confirmer.",
    period: ["période", "périodes"], person: ["personne", "personnes"],
    total: "Total estimé des heures de présence"
  },
  en: {
    intro: "These are my estimates for the schedules to be confirmed.",
    period: ["period", "periods"], person: ["person", "people"],
    total: "Estimated total staff hours"
  },
  es: {
    intro: "Estas son mis estimaciones para los horarios por confirmar.",
    period: ["período", "períodos"], person: ["persona", "personas"],
    total: "Total estimado de horas de trabajo"
  }
};

function counted(value, labels) {
  return value + " " + labels[value === 1 ? 0 : 1];
}

function describe(rows, result, lang) {
  const copy = wording[lang];
  const lines = result.rows.map((subtotal, index) => {
    // The calculator already checked each count and duration. Derive the
    // original quarter hours from integer minutes, never from display text.
    const periods = Number(rows[index].periods);
    const people = Number(rows[index].people);
    const factor = periods * people;
    const duration = coverageHours({
      minMinutes: subtotal.minMinutes / factor, maxMinutes: subtotal.maxMinutes / factor
    }, lang);
    return "• " + counted(periods, copy.period) + " × " + counted(people, copy.person) +
      " × (" + duration + ") = " + coverageHours(subtotal, lang);
  });
  return [copy.intro, ...lines, copy.total + " · " + coverageHours(result, lang)].join("\n");
}

export function estimateForRequest(rows, lang) {
  if (typeof lang !== "string" || !Object.hasOwn(wording, lang)) return null;
  const result = estimateSchedule(rows);
  if (!result?.rows) return result;
  const french = describe(rows, result, "fr");
  return { ...result, brief: { french, local: lang === "fr" ? french : describe(rows, result, lang) } };
}
