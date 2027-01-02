import { matchesApprovalReceipt, nextReviewVersion, parseApproval } from "./approval.mjs";

// Each read and each decision has its own deadline. Never retry a decision
// after a timeout, even if a transport ignores cancellation while decoding.
async function exchange(url, body, { signal, request = fetch, clock = globalThis }) {
  if (signal?.aborted) return null;
  const controller = new AbortController();
  const active = controller.signal;
  let timer, cancel;
  const interrupted = new Promise(resolve => {
    cancel = () => { resolve(null); controller.abort(); };
    signal?.addEventListener("abort", cancel, { once: true });
    timer = clock.setTimeout(() => {
      resolve({ timeout: true });
      controller.abort();
    }, 15000);
  });
  async function transfer() {
    const response = await request(url, {
      mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error", signal: active,
      ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : { method: "GET" })
    });
    if (active.aborted || response.redirected) return null;
    if (response.status === 401 || response.status === 403) return { denied: true };
    if (response.status !== 200) return { status: response.status };
    if (response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
    const payload = await response.json();
    return active.aborted ? null : { status: 200, payload };
  }
  try {
    const result = await Promise.race([transfer(), interrupted]);
    return signal?.aborted ? null : result;
  } catch {
    return null;
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

export async function loadTimesheet(scope, period, options = {}) {
  if (scope !== "agent" && scope !== "supervision") return null;
  const params = new URLSearchParams({ start: period.startDay, end: period.endDay });
  return exchange("/api/" + scope + "/timesheets?" + params, null, options);
}

export async function submitReview(decision, options = {}) {
  const parsed = parseApproval(decision);
  if (!parsed || parsed.status !== decision.status || !nextReviewVersion(parsed.expectedVersion)) return null;
  const { shiftId, action, expectedVersion } = parsed;
  const result = await exchange("/api/supervision/timesheets/approval", { shiftId, action, expectedVersion }, options);
  if (result?.denied && !options.signal?.aborted) return { denied: true };
  if (result?.status === 409) return { conflict: true };
  return result?.status === 200 && matchesApprovalReceipt(result.payload, parsed) ? { confirmed: true } : null;
}
