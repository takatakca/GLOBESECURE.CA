import { serviceOptions } from "./quote-services.mjs";
import { recipient } from "./mailbox.mjs";
import { messageLimits } from "./message-length.mjs";
import { intakeTextIssue } from "./intake-text.mjs";
import { fieldTooLong } from "./intake-fields.mjs";
const services = new Set(serviceOptions.map(([code]) => code));
const clean = (value) => typeof value === "string" ? value.trim() : "";
export function validateContact(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Données invalides." };
  const issue = intakeTextIssue(input, "contact");
  if (issue) return issue;
  const name = clean(input.name);
  const email = recipient(input.email);
  const organization = clean(input.organization);
  const phone = clean(input.phone);
  const service = clean(input.service);
  const message = clean(input.message);
  if (name.length < 2 || fieldTooLong("name", name)) return { ok: false, field: "name", error: "Saisissez un nom de 2 à 100 caractères." };
  if (!email || fieldTooLong("email", email)) return { ok: false, field: "email", error: "Saisissez une seule adresse courriel valide." };
  if (fieldTooLong("organization", organization)) return { ok: false, field: "organization", error: "Limitez le nom de l’organisation à 120 caractères." };
  if (fieldTooLong("phone", phone)) return { ok: false, field: "phone", error: "Limitez le téléphone à 35 caractères." };
  if (!services.has(service)) return { ok: false, field: "service", error: "Choisissez un type de mandat dans la liste." };
  if (message.length < messageLimits.contact.min || message.length > messageLimits.contact.max) return { ok: false, field: "message", error: "Précisez votre demande en 15 à 3 000 caractères, hors espaces de début et de fin." };
  if (input.consent !== true) return { ok: false, field: "consent", error: "Votre consentement est requis." };
  return { ok: true, data: { name, email, organization, phone, service, message } };
}
export function redactLogValue(input) {
  return typeof input === "string" ? input.replace(/[\r\n\t]/g, " ").slice(0, 120) : "";
}
