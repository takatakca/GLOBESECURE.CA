import { validVisitAttempt } from "./patrol-entry.mjs";

// A timed-out POST may have committed. Settle independently of the browser
// aborting fetch, and never retry or follow a redirect with the marker.
export async function patrolExchange(kind, payload, { signal, request = fetch, clock = globalThis } = {}) {
  const writing = kind === "visit";
  if (signal?.aborted || (writing ? !validVisitAttempt(payload) : kind !== "read" || payload != null)) return null;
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
    const response = await request(writing ? "/api/agent/patrol" : "/api/agent/shifts", {
      signal: transport.signal, cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error",
      ...(writing ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      } : { method: "GET" }),
    });
    const { status } = response;
    if (transport.signal.aborted || response.redirected ||
        (writing ? ![201, 400, 401, 403, 404, 409].includes(status) : status !== 200) ||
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
