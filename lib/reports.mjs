export function validReportId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function reportContent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const incidentId = input.incidentId;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!validReportId(incidentId)) return null;
  if (title.length < 5 || title.length > 140 || body.length < 40 || body.length > 5000) return null;
  return { incidentId, title, body };
}

export function validPublication(input) {
  return input?.reviewed === true ? reportContent(input) : null;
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
  return { incidentId: draft.incidentId, ...preview, reviewed: true };
}
