import { DEFAULT_JSON_BYTES } from "./read-json.mjs";

export function validReportId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function reportTimestamp(value) {
  // PostgreSQL timestamptz reaches the browser as a UTC JS Date.
  return typeof value === "string" && value.length === 24 && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

// PostgreSQL counts Unicode code points and cannot store NUL in text.
// Keep the existing HTML/JS upper bounds in UTF-16 code units.
export function reportFieldError(field, value) {
  if (typeof value !== "string" || (field !== "title" && field !== "body")) return "Texte invalide.";
  const text = value.trim();
  const title = field === "title";
  if (/[\u0000\p{Cs}]/u.test(text)) {
    return title ? "Le titre contient un caractère non pris en charge. Retapez le passage concerné."
      : "Le résumé contient un caractère non pris en charge. Retapez le passage concerné.";
  }
  if (text.length > (title ? 140 : 5000)) return title ? "Raccourcissez le titre." : "Raccourcissez le résumé.";
  if ([...text].length < (title ? 5 : 40)) {
    return title ? "Le titre doit contenir au moins 5 caractères sans les espaces de début et de fin."
      : "Le résumé doit contenir au moins 40 caractères sans les espaces de début et de fin.";
  }
  return "";
}

export function reportContent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { incidentId, title, body } = input;
  if (!validReportId(incidentId) || reportFieldError("title", title) || reportFieldError("body", body)) return null;
  return { incidentId, title: title.trim(), body: body.trim() };
}

export function validPublication(input) {
  return input?.reviewed === true ? reportContent(input) : null;
}

// Measure the normalized JSON including its envelope and escaped text.
// Only explicitly reviewed content can leave this module as a wire body.
function encode(content) {
  const body = JSON.stringify({ ...content, reviewed: true });
  const bytes = new TextEncoder().encode(body).byteLength;
  return { body, bytes, excess: Math.max(0, bytes - DEFAULT_JSON_BYTES) };
}

export function reportSize(draft) {
  const content = reportContent(draft);
  if (!content) return null;
  const { bytes, excess } = encode(content);
  return { bytes, excess, limit: DEFAULT_JSON_BYTES };
}

export function encodedPublication(payload) {
  const content = validPublication(payload);
  return content ? { ...encode(content), incidentId: content.incidentId } : null;
}

// Never infer an incident from the order of a refreshed list. Only the
// public text enters the preview, even when the incident contains notes.
export function reportPreview(draft, incidents) {
  const content = reportContent(draft);
  if (!content || !Array.isArray(incidents) ||
      !incidents.some(item => item?.id === content.incidentId)) return null;
  return { title: content.title, body: content.body };
}

export function reviewedPayload(draft, approval, incidents) {
  const preview = reportPreview(draft, incidents);
  if (!preview || !approval || approval.incidentId !== draft.incidentId ||
      approval.title !== draft.title || approval.body !== draft.body) return null;
  if (reportSize(draft).excess) return null;
  return { incidentId: draft.incidentId, ...preview, reviewed: true };
}
