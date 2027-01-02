// Single-line values appear next to a field label. Check the original
// value before trimming, including separators at either end of a field.
const singleLine = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u;
// Preserve tabs, LF and CR in free text, including CRLF from pasted text.
const message = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\p{Cs}]/u;
const contact = ["name", "email", "organization", "phone", "service", "message"];
const careers = ["name", "email", "city", "interest", "message"];

function issue(field) {
  if (field === "website") return { ok: false, error: "Vérifiez les champs du formulaire." };
  return {
    ok: false, field,
    error: field === "message"
      ? "Vérifiez les caractères du message et saisissez de nouveau le passage concerné."
      : "Saisissez du texte sur une seule ligne, sans tabulation ni caractère de contrôle."
  };
}

export function intakeTextIssue(input, kind) {
  const trap = input.website;
  if (trap !== undefined && (typeof trap !== "string" || singleLine.test(trap) || trap.trim())) {
    return issue("website");
  }
  for (const field of kind === "contact" ? contact : careers) {
    const value = input[field];
    // Omitted optional values stay optional. The existing per-form rules
    // still handle required fields, consent, lengths and allowed choices.
    if (value === undefined) continue;
    const invalid = field === "message" ? message : singleLine;
    if (typeof value !== "string" || invalid.test(value)) return issue(field);
  }
  return null;
}

// FormData replaces isolated UTF-16 surrogates with U+FFFD. Inspect
// the original controls first so a damaged value can be corrected.
export function originalTextIssue(controls) {
  for (const { name, value, disabled } of controls) {
    if (disabled || (!contact.includes(name) && !careers.includes(name) && name !== "website")) continue;
    if (typeof value === "string" && /\p{Cs}/u.test(value)) return issue(name);
  }
  return null;
}
