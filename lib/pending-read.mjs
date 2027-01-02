import { validPendingPage } from "./pending-reports.mjs";
import { validReportId } from "./reports.mjs";

// End the read even if a transport ignores abort or its JSON parser stalls.
// Navigating away must never yield a selectable page to the new view.
export function startPendingRead(cursor, request = fetch, clock = globalThis) {
  const controller = new AbortController();
  const { signal } = controller;
  let resolveResult;
  const result = new Promise(resolve => { resolveResult = resolve; });
  const timer = clock.setTimeout(() => finish({ kind: "timeout" }), 15000);

  function finish(value) {
    if (!resolveResult) return;
    clock.clearTimeout(timer);
    resolveResult(value);
    resolveResult = null;
    if (value.kind !== "ready") controller.abort();
  }

  async function read() {
    if (cursor !== null && !validReportId(cursor)) return finish({ kind: "unavailable" });
    const query = cursor ? "?" + new URLSearchParams({ cursor }) : "";
    const response = await request("/api/supervision/reports/pending" + query, {
      method: "GET", cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error", signal
    });
    if (signal.aborted) return;
    if (response.status !== 200 || response.redirected) return finish({ kind: "unavailable" });
    const page = await response.json();
    if (!signal.aborted) {
      finish(validPendingPage(page, cursor) ? { kind: "ready", page } : { kind: "unavailable" });
    }
  }

  read().catch(() => finish({ kind: "unavailable" }));
  return { result, cancel: () => finish({ kind: "cancelled" }) };
}
