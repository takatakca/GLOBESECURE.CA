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
  return quoteOrigin(value)?.code ?? "";
}

// Build the return link from the catalog entry. Never copy the incoming
// URL, a referrer, a return parameter or a form field into its destination.
export function quoteOrigin(value) {
  const entry = catalogOptions.find(([code]) => code === value);
  if (!entry) return null;
  const [code, label] = entry;
  return { code, label, href: "/services/" + code };
}
