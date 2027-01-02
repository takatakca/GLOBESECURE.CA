import { activeShiftSnapshot } from "./active-shifts.mjs";
import { validAssignmentId as validUuid } from "./assignments.mjs";
import { categories } from "./incidents.mjs";
import { journalPath, validJournalDay, validJournalPage } from "./incident-journal.mjs";

function privateJson(headers) {
  const type = headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const cache = (headers.get("cache-control") ?? "").toLowerCase().split(",").map(s => s.trim());
  return type === "application/json" && !headers.has("content-range") &&
    cache.includes("no-store") && cache.includes("private") && !cache.includes("public");
}

// A view change cancels the entire read. The deadline also settles the UI
// when the transport or JSON reader ignores an aborted signal.
async function readPage(url, hasCursor, validate, owner, { request = fetch, clock = globalThis } = {}) {
  if (owner.aborted) return null;
  const controller = new AbortController();
  const { signal } = controller;
  const unavailable = { kind: "unavailable" };
  async function load() {
    const response = await request(url, {
      method: "GET", mode: "same-origin", credentials: "same-origin",
      cache: "no-store", redirect: "error", signal
    });
    if (signal.aborted || response.redirected) return unavailable;
    if (response.status === 401 || response.status === 403) return { kind: "denied" };
    if (response.status === 404 && hasCursor) return { kind: "missing" };
    if (response.status !== 200 || !privateJson(response.headers)) return unavailable;
    const body = await response.json();
    if (signal.aborted) return unavailable;
    const page = validate(body);
    return page ? { kind: "ready", page } : unavailable;
  }

  let cancel, timer;
  const interrupted = new Promise(resolve => {
    cancel = () => {
      resolve(null);
      controller.abort();
    };
    owner.addEventListener("abort", cancel, { once: true });
    timer = clock.setTimeout(() => {
      resolve({ kind: "timeout" });
      controller.abort();
    }, 15000);
  });
  try {
    const outcome = await Promise.race([load(), interrupted]);
    return owner.aborted ? null : outcome;
  } catch {
    return owner.aborted ? null : unavailable;
  } finally {
    clock.clearTimeout(timer);
    owner.removeEventListener("abort", cancel);
    controller.abort();
  }
}

function validPath(path) {
  return Array.isArray(path) && path.every(validUuid) &&
    new Set(path.map(id => id.toLowerCase())).size === path.length;
}

export async function readActiveShifts(path, signal, options) {
  if (!validPath(path)) return { kind: "unavailable" };
  const query = path.length ? "?" + new URLSearchParams({ after: path.at(-1) }) : "";
  return readPage("/api/supervision/active" + query, path.length > 0,
    body => activeShiftSnapshot(body, path), signal, options);
}

export async function readIncidentJournal(query, signal, options) {
  if (!validPath(query?.path) || (query.category !== "" && !categories.includes(query.category)) ||
      (query.day !== undefined && query.day !== "" && !validJournalDay(query.day)))
    return { kind: "unavailable" };
  return readPage(journalPath(query), query.path.length > 0,
    body => validJournalPage(body, query) ? body : null, signal, options);
}
