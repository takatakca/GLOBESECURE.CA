const catalogOptions = [
  ["evenementiel", "Sécurité événementielle"],
  ["sante", "Sécurité hospitalière"],
  ["entreprises", "Sécurité d’entreprise"],
  ["chantiers", "Surveillance de chantiers"],
  ["commerces", "Sécurité des commerces"],
  ["alarmes", "Réponse aux alarmes"]
];

export const serviceOptions = [...catalogOptions, ["autre", "Autre mandat"]];

// Next supplies an array for repeated parameters. Only a single exact public
// catalog code can suggest a choice. "Other" remains a manual selection.
export function suggestedService(value) {
  return catalogOptions.some(([code]) => code === value) ? value : "";
}
