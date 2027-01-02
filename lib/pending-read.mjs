import { pendingQuery, validPendingPage } from "./pending-reports.mjs";
import { completeReportJson, reviewedPayload, validReportId } from "./reports.mjs";
import { watchVisibleRead } from "./visible-read.mjs";

function pendingAnchors(path) {
  if (!Array.isArray(path) || path[0] !== null) return null;
  const seen = new Set();
  for (const id of path.slice(1)) {
    if (!validReportId(id) || seen.has(id.toLowerCase())) return null;
    seen.add(id.toLowerCase());
  }
  return seen;
}

export function watchPendingReports(path, filters, publish, { doc, win, request, clock } = {}) {
  const seen = pendingAnchors(path);
  return watchVisibleRead(signal => {
    if (!seen) return { kind: "missing" };
    const read = startPendingRead(path.at(-1), filters, request, clock);
    signal.addEventListener("abort", read.cancel, { once: true });
    return read.result.finally(() => signal.removeEventListener("abort", read.cancel));
  }, snapshot => {
    if (!snapshot) return publish(null);
    const { value, signal } = snapshot;
    const view = { path, filters, signal };
    if (value?.kind === "ready" && !value.page.incidents.some(item => seen.has(item.id.toLowerCase()))) {
      return publish({ ...view, page: value.page });
    }
    if (value?.kind === "missing" || value?.kind === "ready") return publish({ ...view,
      error: "La suite de cette liste n’est plus disponible. Revenez à la page précédente ou actualisez depuis le début avec les mêmes filtres." });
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
    if (signal.aborted) return;
    if (!validPendingPage(page, cursor, { day, category })) return finish({ kind: "unavailable" });
    const anchor = response.headers.get("X-Pending-Anchor");
    if (cursor && !page.incidents.length) {
      if (anchor === "missing") return finish({ kind: "missing" });
      if (anchor !== "valid") return finish({ kind: "unavailable" });
    } else if (anchor !== null && (!cursor || anchor !== "valid")) {
      return finish({ kind: "unavailable" });
    }
    finish({ kind: "ready", page });
  }

  read().catch(() => finish({ kind: "unavailable" }));
  return { result, cancel: () => finish({ kind: "cancelled" }) };
}
