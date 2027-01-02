import { validVisitAttempt } from "./patrol-entry.mjs";
import { visitHistoryUrl } from "./patrol-history.mjs";

function operation(kind, payload) {
  if (kind === "read" && payload == null) return { url: "/api/agent/shifts", statuses: [200] };
  if (kind === "visit" && validVisitAttempt(payload)) {
    return { url: "/api/agent/patrol", statuses: [201, 400, 401, 403, 404, 409] };
  }
  if (kind !== "history" || !payload || typeof payload !== "object" || Array.isArray(payload) ||
      Object.keys(payload).length !== 2 || !Object.hasOwn(payload, "shiftId") || !Object.hasOwn(payload, "after")) return null;
  const url = visitHistoryUrl(payload.shiftId, payload.after);
  return url ? { url, statuses: payload.shiftId === null ? [200] : [200, 404, 409] } : null;
}

// A timed-out POST may have committed. Settle independently of the browser
// aborting fetch, and never retry or follow a redirect with the marker.
export async function patrolExchange(kind, payload, { signal, request = fetch, clock = globalThis } = {}) {
  const target = operation(kind, payload);
  if (signal?.aborted || !target) return null;
  const transport = new AbortController();
  let cancel, timer;
  const interrupted = new Promise(resolve => {
    cancel = () => {
      resolve(null);
      transport.abort();
    };
    signal?.addEventListener("abort", cancel, { once: true });
    timer = clock.setTimeout(cancel, 15000);
  });
  async function transfer() {
    const response = await request(target.url, {
      signal: transport.signal, cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error",
      ...(kind === "visit" ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      } : { method: "GET" }),
    });
    const { status } = response;
    if (transport.signal.aborted || response.redirected ||
        !target.statuses.includes(status) ||
        response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
    const data = await response.json();
    return { status, data };
  }
  try {
    const result = await Promise.race([transfer(), interrupted]);
    return transport.signal.aborted ? null : result;
  } catch {
    return null;
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
