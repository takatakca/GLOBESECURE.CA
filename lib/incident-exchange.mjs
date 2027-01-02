import { validIncident } from "./incidents.mjs";
import { exact } from "./incident-receipt.mjs";

// Settle independently of an abort during JSON. A check is always a GET
// carrying two opaque references, never a replay of the draft.
export async function exchangeIncident(kind, body, outcome, { signal, request = fetch, clock = globalThis } = {}) {
  if (kind !== "submit" && kind !== "lookup") return "unknown";
  const reading = kind === "lookup";
  const statuses = reading ? [200, 409] : [200, 201, 400, 409];
  const keys = ["shiftId", "attemptId", "category", "summary"];
  const sent = validIncident(body);
  if (signal?.aborted || !sent?.attemptId || !exact(body, keys) ||
      keys.some(key => sent[key] !== body[key])) return "unknown";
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
    const path = reading ? "/api/agent/incidents/receipt" : "/api/agent/incidents";
    const response = await request(path, {
      signal: controller.signal, credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
      ...(reading ? {
        method: "GET", headers: { "X-Incident-Shift": sent.shiftId, "X-Incident-Attempt": sent.attemptId }
      } : {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent)
      })
    });
    if (controller.signal.aborted || response.redirected || !statuses.includes(response.status) ||
        response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return "unknown";
    return outcome(response.status, await response.json(), sent);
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
