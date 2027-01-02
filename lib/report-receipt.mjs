import { completeReportJson, encodedPublication, reportTimestamp, validReportId } from "./reports.mjs";

const endpoint = "/api/supervision/reports";
const settings = { cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error" };

function exact(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function matches(value, expected) {
  return validReportId(value) && value.toLowerCase() === expected.toLowerCase();
}

// Include response parsing in the deadline. A timeout cannot undo a write
// already accepted by the server, so neither operation retries the POST.
async function bounded(operation, delay, clock, owner) {
  if (owner?.aborted) return { kind: "unknown" };
  const controller = new AbortController();
  let timer, cancel;
  const expired = new Promise(resolve => {
    cancel = () => {
      resolve({ kind: "unknown" });
      controller.abort();
    };
    owner?.addEventListener("abort", cancel, { once: true });
    timer = clock.setTimeout(cancel, delay);
  });
  try {
    const receipt = await Promise.race([operation(controller.signal), expired]);
    return owner?.aborted ? { kind: "unknown" } : receipt;
  } catch {
    return { kind: "unknown" };
  } finally {
    clock.clearTimeout(timer);
    owner?.removeEventListener("abort", cancel);
  }
}

export async function publishReviewedReport(payload, request = fetch, clock = globalThis, owner) {
  const encoded = encodedPublication(payload);
  if (!encoded) return { kind: "invalid" };
  if (encoded.excess) return { kind: "oversize" };
  const { incidentId } = encoded;
  return bounded(async signal => {
    const response = await request(endpoint, {
      ...settings, method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: encoded.body
    });
    if (signal.aborted || response.redirected) return { kind: "unknown" };
    if ([401, 403, 404].includes(response.status)) return { kind: "denied" };
    if (response.status === 413) return { kind: "oversize" };
    if ([400, 415].includes(response.status)) return { kind: "invalid" };
    if ((response.status !== 201 && response.status !== 409) || !completeReportJson(response)) return { kind: "unknown" };
    const data = await response.json();
    if (response.status === 409) {
      return exact(data, ["error", "code", "incident_id"]) && data.code === "already_published" &&
        matches(data.incident_id, incidentId) && typeof data.error === "string" && data.error.trim()
        ? { kind: "exists" } : { kind: "unknown" };
    }
    return exact(data, ["ok", "report"]) && data.ok === true &&
      exact(data.report, ["id", "incident_id", "published_at"]) && matches(data.report.incident_id, incidentId) &&
      validReportId(data.report.id) && reportTimestamp(data.report.published_at)
      ? { kind: "confirmed" } : { kind: "unknown" };
  }, 30000, clock, owner);
}

export async function checkReportReceipt(incidentId, request = fetch, clock = globalThis, owner) {
  if (!validReportId(incidentId)) return { kind: "invalid" };
  return bounded(async signal => {
    const response = await request(endpoint + "/receipt", {
      ...settings, method: "GET", signal, headers: { "X-Report-Incident": incidentId }
    });
    if (signal.aborted || response.redirected) return { kind: "unknown" };
    if ([401, 403, 404].includes(response.status)) return { kind: "denied" };
    if (response.status !== 200 || !completeReportJson(response)) return { kind: "unknown" };
    const data = await response.json();
    if (!matches(data?.incident_id, incidentId)) return { kind: "unknown" };
    if (data.published === false && exact(data, ["incident_id", "published"])) return { kind: "pending" };
    if (data.published === true && exact(data, ["incident_id", "published", "published_at"]) && reportTimestamp(data.published_at)) {
      return { kind: "exists", publishedAt: data.published_at };
    }
    return { kind: "unknown" };
  }, 15000, clock, owner);
}
