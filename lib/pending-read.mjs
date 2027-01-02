import { pendingQuery, validPendingPage } from "./pending-reports.mjs";
import { completeReportJson, reviewedPayload, validReportId } from "./reports.mjs";
import { watchVisibleRead } from "./visible-read.mjs";

export function watchPendingReports(path, filters, publish, { doc, win, request, clock } = {}) {
  return watchVisibleRead(signal => {
    const read = startPendingRead(path.at(-1), filters, request, clock);
    signal.addEventListener("abort", read.cancel, { once: true });
    return read.result.finally(() => signal.removeEventListener("abort", read.cancel));
  }, snapshot => {
    if (!snapshot) return publish(null);
    const { value, signal } = snapshot;
    const view = { path, filters, signal };
    if (value?.kind === "ready") return publish({ ...view, page: value.page });
    publish({ ...view, error: value?.kind === "timeout"
      ? "La lecture a dépassé 15 secondes. Vous pouvez réessayer sans perdre votre texte."
      : "Liste indisponible. Actualisez les incidents avant la relecture." });
  }, { doc, win });
}

// A positive receipt can restore the draft of an incident which is no
// longer listed. It cannot authorize publication or cross a page change.
export function visibleReportDraft(incidentId, view, proof) {
  if (!validReportId(incidentId) || !view?.page || !view.signal || view.signal.aborted) return false;
  return view.page.incidents.some(item => item.id === incidentId) ||
    (proof?.signal === view.signal && proof.incidentId === incidentId &&
      (proof.kind === "exists" || proof.kind === "pending"));
}

// Even an identical incident and text require a new review after a tab restore.
export function currentPublication(draft, approval, view, needsCheck) {
  if (needsCheck || !view?.page || !view.signal || view.signal.aborted ||
      approval?.signal !== view.signal) return null;
  return reviewedPayload(draft, approval.draft, view.page.incidents);
}

// End the read even if a transport ignores abort or its JSON parser stalls.
// Navigating away must never yield a selectable page to the new view.
export function startPendingRead(cursor, { day = null, category = null } = {}, request = fetch, clock = globalThis) {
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
    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    if (day !== null) params.set("day", day);
    if (category !== null) params.set("category", category);
    if (!pendingQuery(params)) return finish({ kind: "unavailable" });
    const query = params.size ? "?" + params : "";
    const response = await request("/api/supervision/reports/pending" + query, {
      method: "GET", cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error", signal
    });
    if (signal.aborted) return;
    if (response.status !== 200 || !completeReportJson(response)) return finish({ kind: "unavailable" });
    const page = await response.json();
    if (!signal.aborted) {
      finish(validPendingPage(page, cursor, { day, category }) ? { kind: "ready", page } : { kind: "unavailable" });
    }
  }

  read().catch(() => finish({ kind: "unavailable" }));
  return { result, cancel: () => finish({ kind: "cancelled" }) };
}
