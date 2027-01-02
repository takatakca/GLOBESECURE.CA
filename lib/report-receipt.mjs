import { validPublication, validReportId } from "./reports.mjs";

const endpoint = "/api/supervision/reports";
const settings = { cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error" };
const timestamp = value => typeof value === "string" && Number.isFinite(Date.parse(value));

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
  const content = validPublication(payload);
  if (!content) return { kind: "invalid" };
  return bounded(async signal => {
    const response = await request(endpoint, {
      ...settings, method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...content, reviewed: true })
    });
    if (response.status === 409) return { kind: "exists" };
    if ([401, 403, 404].includes(response.status)) return { kind: "denied" };
    if ([400, 413, 415].includes(response.status)) return { kind: "invalid" };
    if (response.status !== 201) return { kind: "unknown" };
    const data = await response.json();
    return data?.ok === true && validReportId(data.report?.id) && timestamp(data.report.published_at)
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
    if (data?.published === false && Object.keys(data).length === 1) return { kind: "pending" };
    if (data?.published === true && timestamp(data.published_at)) {
      return { kind: "exists", publishedAt: data.published_at };
    }
    return { kind: "unknown" };
  }, 15000, clock);
}
