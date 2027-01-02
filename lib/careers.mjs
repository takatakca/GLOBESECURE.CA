import { recipient } from "./mailbox.mjs";
import { messageLimits } from "./message-length.mjs";
import { intakeTextIssue } from "./intake-text.mjs";
import { fieldTooLong } from "./intake-fields.mjs";

const interests = new Set(["agent","supervision","operations","other"]);
export function validateCareer(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Demande invalide." };
  const issue = intakeTextIssue(input, "careers");
  if (issue) return issue;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = recipient(input.email);
  const city = typeof input.city === "string" ? input.city.trim() : "";
  const interest = typeof input.interest === "string" ? input.interest : "";
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (name.length < 2 || fieldTooLong("name", name)) return { ok: false, field: "name", error: "Saisissez un nom de 2 à 100 caractères." };
  if (!email || fieldTooLong("email", email)) return { ok: false, field: "email", error: "Saisissez une seule adresse courriel valide." };
  if (fieldTooLong("city", city)) return { ok: false, field: "city", error: "Limitez le nom de la ville à 120 caractères." };
  if (!interests.has(interest)) return { ok: false, field: "interest", error: "Choisissez un domaine d’intérêt dans la liste." };
  if (message.length < messageLimits.careers.min || message.length > messageLimits.careers.max) return { ok: false, field: "message", error: "Présentez-vous en 20 à 2 000 caractères, hors espaces de début et de fin." };
  if (input.consent !== true) return { ok: false, field: "consent", error: "Votre consentement est requis." };
  return { ok: true, data: { name, email, city, interest, message } };
}
