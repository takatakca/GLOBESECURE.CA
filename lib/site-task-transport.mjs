import { validAssignmentId as validId } from "./assignments.mjs";
import { parseSiteTask } from "./site-tasks.mjs";

// Compare with the same normalized fields that the server persists.
export function matchesTaskReceipt(change, status, body) {
  const create = change?.action === "create";
  const revise = change?.action === "revise";
  const input = parseSiteTask(change, create || revise ? "globesecure_supervisor" : "globesecure_agent");
  if (!input || status !== (create ? 201 : 200) || !body || Array.isArray(body) ||
      !Object.hasOwn(body, "task") || Object.keys(body).length !== 1) return false;
  const row = body.task;
  if (!validId(row?.id) || Array.isArray(row) || Object.hasOwn(row, "error")) return false;
  if (!create && row.id !== input.taskId.toLowerCase()) return false;
  if (create || revise) {
    if (create && (row.assignment_id !== input.assignmentId.toLowerCase() ||
        row.assignment_version !== input.assignmentVersion)) return false;
    return row.status === "pending" && row.version === (create ? 1 : input.version + 1) &&
      row.title === input.title && row.instructions === input.instructions &&
      row.due_at === input.dueAt && row.proof === "";
  }
  return row.version === input.version && row.shift_id === input.shiftId.toLowerCase() &&
    row.status === (input.action === "complete" ? "completed" : "acknowledged") &&
    row.proof === (input.proof ?? "");
}

async function exchange(url, change, signal, request) {
  const options = { signal, credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store" };
  if (change) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(change);
  }
  const response = await request(url, options);
  if (signal.aborted || response.redirected) return { kind: change ? "uncertain" : "unavailable" };
  const { status } = response;
  if (status === 409) return { kind: "conflict" };
  if (status === 401 || status === 403 || status === 404) return { kind: "denied" };
  if (!change) return status === 200 ? { kind: "page", data: await response.json() } : { kind: "unavailable" };
  if (status === 400 || status === 422) return { kind: "invalid" };
  if (status !== (change.action === "create" ? 201 : 200)) return { kind: "uncertain" };
  const body = await response.json();
  return { kind: matchesTaskReceipt(change, status, body) ? "saved" : "uncertain" };
}

// Each read or write gets its own deadline, including JSON consumption.
// Aborting the exchange does not establish whether a POST committed.
export async function requestSiteTasks(url, change, signal, request = fetch, clock = globalThis) {
  if (signal.aborted) return { kind: "aborted" };
  const controller = new AbortController();
  const failure = { kind: change ? "uncertain" : "unavailable" };
  let stop;
  const interrupted = new Promise(resolve => {
    stop = () => {
      resolve(failure);
      controller.abort();
    };
  });
  signal.addEventListener("abort", stop, { once: true });
  const timer = clock.setTimeout(stop, 15000);
  try {
    const result = await Promise.race([exchange(url, change, controller.signal, request), interrupted]);
    if (signal.aborted) return { kind: "aborted" };
    return controller.signal.aborted ? failure : result;
  } catch {
    return signal.aborted ? { kind: "aborted" } : failure;
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
