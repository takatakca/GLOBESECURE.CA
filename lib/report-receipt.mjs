import { encodedPublication, validReportId } from "./reports.mjs";

const endpoint = "/api/supervision/reports";
const settings = { cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error" };

function exact(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function matches(value, expected) {
  return validReportId(value) && value.toLowerCase() === expected.toLowerCase();
}

function timestamp(value) {
  // The API serializes a PostgreSQL timestamptz as a UTC JS Date. Reject
  // normalized invalid dates, local timestamps and partial dates.
  return typeof value === "string" && value.length === 24 && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

// Include response parsing in the deadline. A timeout cannot undo a write
// already accepted by the server, so neither operation retries the POST.
async function bounded(operation, delay, clock) {
  const controller = new AbortController();
  let timer;
  const expired = new Promise(resolve => {
    timer = clock.setTimeout(() => {
      resolve({ kind: "unknown" });
      controller.abort();
    }, delay);
  });
  try {
    return await Promise.race([operation(controller.signal), expired]);
  } catch {
    return { kind: "unknown" };
  } finally {
    clock.clearTimeout(timer);
  }
}

export async function publishReviewedReport(payload, request = fetch, clock = globalThis) {
  const encoded = encodedPublication(payload);
  if (!encoded) return { kind: "invalid" };
  if (encoded.excess) return { kind: "oversize" };
  const { incidentId } = encoded;
  return bounded(async signal => {
    const response = await request(endpoint, {
      ...settings, method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: encoded.body
    });
    if ([401, 403, 404].includes(response.status)) return { kind: "denied" };
    if (response.status === 413) return { kind: "oversize" };
    if ([400, 415].includes(response.status)) return { kind: "invalid" };
    if (response.status !== 201 && response.status !== 409) return { kind: "unknown" };
    const data = await response.json();
    if (response.status === 409) {
      return exact(data, ["error", "code", "incident_id"]) && data.code === "already_published" &&
        matches(data.incident_id, incidentId) && typeof data.error === "string" && data.error.trim()
        ? { kind: "exists" } : { kind: "unknown" };
    }
    return exact(data, ["ok", "report"]) && data.ok === true &&
      exact(data.report, ["id", "incident_id", "published_at"]) && matches(data.report.incident_id, incidentId) &&
      validReportId(data.report.id) && timestamp(data.report.published_at)
      ? { kind: "confirmed" } : { kind: "unknown" };
  }, 30000, clock);
}

export async function checkReportReceipt(incidentId, request = fetch, clock = globalThis) {
  if (!validReportId(incidentId)) return { kind: "invalid" };
  return bounded(async signal => {
    const response = await request(endpoint + "/receipt", {
      ...settings, method: "GET", signal, headers: { "X-Report-Incident": incidentId }
    });
    if ([401, 403, 404].includes(response.status)) return { kind: "denied" };
    if (response.status !== 200) return { kind: "unknown" };
    const data = await response.json();
    if (!matches(data?.incident_id, incidentId)) return { kind: "unknown" };
    if (data.published === false && exact(data, ["incident_id", "published"])) return { kind: "pending" };
    if (data.published === true && exact(data, ["incident_id", "published", "published_at"]) && timestamp(data.published_at)) {
      return { kind: "exists", publishedAt: data.published_at };
    }
    return { kind: "unknown" };
  }, 15000, clock);
}
