import { categories, fitsIncidentRequest, validIncident } from "./incidents.mjs";
import { exact } from "./incident-receipt.mjs";
import { shiftJournalUrl, validShiftJournal } from "./shift-incidents.mjs";

export async function exchangeIncident(kind, body, outcome, options) {
  if (kind !== "submit" && kind !== "lookup") return "unknown";
  const reading = kind === "lookup";
  const statuses = reading ? [200, 409] : [200, 201, 400, 409, 413];
  const keys = ["shiftId", "attemptId", "category", "summary"];
  const sent = validIncident(body);
  if (!sent?.attemptId || !exact(body, keys) ||
      keys.some(key => sent[key] !== body[key])) return "unknown";
  if (!reading && !fitsIncidentRequest(sent)) return "tooLarge";
  const path = reading ? "/api/agent/incidents/receipt" : "/api/agent/incidents";
  const init = reading ? {
    method: "GET", headers: { "X-Incident-Shift": sent.shiftId, "X-Incident-Attempt": sent.attemptId }
  } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent)
  };
  const result = await transferJson(path, init, statuses, (status, data) => {
    const state = outcome(status, data, sent);
    if (!["created", "replayed", "matched"].includes(state)) return state;
    // Only the validated receipt travels back across the timeout race.
    // A manual lookup may include the full report. Never retain its text.
    const { id, created_at } = data.incident;
    return { state, receipt: { id, created_at, shiftId: sent.shiftId, category: sent.category } };
  }, options);
  if (options?.signal?.aborted) return "unknown";
  if (typeof result === "string") return result;
  options?.onReceipt?.(result.receipt);
  return result.state;
}

export async function readIncidentJournal(shiftId, path, options) {
  const url = shiftJournalUrl(shiftId, path);
  const category = options?.category;
  if (!url || (category !== undefined && !categories.includes(category))) return "unknown";
  const cursors = [...path];
  // Keep the category out of request URLs. Do not send the report text,
  // attempt reference or earlier anchors when browsing the journal.
  const init = { method: "GET" };
  if (category !== undefined) init.headers = { "X-Incident-Category": category };
  return transferJson(url, init, [200, 404, 409], (status, data) => {
    if (status === 200) return validShiftJournal(data, shiftId, cursors, category) ? data : "unknown";
    const keys = ["shiftId", "after", "code"];
    if (category !== undefined) keys.push("category");
    if (!exact(data, keys) || data.shiftId !== shiftId || data.category !== category ||
        data.after !== (cursors.at(-1) ?? null)) return "unknown";
    if (status === 409 && data.code === "INCIDENT_SHIFT_CHANGED") return "shift";
    if (status === 404 && cursors.length && data.code === "INCIDENT_PAGE_MISSING") return "missing";
    return "unknown";
  }, options);
}

// Settle independently of an abort during JSON, without replaying the request.
async function transferJson(path, init, statuses, outcome, { signal, request = fetch, clock = globalThis } = {}) {
  if (signal?.aborted) return "unknown";
  const controller = new AbortController();
  let settle;
  const interrupted = new Promise(resolve => { settle = resolve; });
  function cancel() {
    settle("unknown");
    controller.abort();
  }
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = clock.setTimeout(cancel, 15000);
  async function transfer() {
    const response = await request(path, {
      ...init, signal: controller.signal, credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store"
    });
    if (controller.signal.aborted || response.redirected) return "unknown";
    if (response.status === 401 || response.status === 403) return "denied";
    if (!statuses.includes(response.status) ||
        response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return "unknown";
    return outcome(response.status, await response.json());
  }
  try {
    const result = await Promise.race([transfer(), interrupted]);
    return controller.signal.aborted ? "unknown" : result;
  } catch {
    return "unknown";
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
