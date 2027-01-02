import { validAssignmentId as validId } from "./assignments.mjs";
import { validTaskTime } from "./site-task-history.mjs";
import { parseSiteTask, storedTaskInstructions } from "./site-tasks.mjs";

// Keep these projections aligned with the RETURNING clauses in site-task-store.
const revision = ["id", "title", "instructions", "due_at", "version", "status", "proof"];
const creation = [...revision, "assignment_id", "assignment_version"];
const progress = [...revision, "shift_id"];

// Compare with the same normalized fields that the server persists.
export function matchesTaskReceipt(change, status, body) {
  const create = change?.action === "create";
  const revise = change?.action === "revise";
  const input = parseSiteTask(change, create || revise ? "globesecure_supervisor" : "globesecure_agent");
  if (!input || status !== (create ? 201 : 200) || !body || Array.isArray(body) ||
      !Object.hasOwn(body, "task") || Object.keys(body).length !== 1) return false;
  const row = body.task;
  const fields = create ? creation : revise ? revision : progress;
  if (!validId(row?.id) || Array.isArray(row) || Object.keys(row).length !== fields.length ||
      !fields.every(key => Object.hasOwn(row, key)) || !Number.isInteger(row.version) ||
      row.version < 1 || row.version > 2147483647) return false;
  if (!create && row.id !== input.taskId.toLowerCase()) return false;
  if (create || revise) {
    if (create && (row.assignment_id !== input.assignmentId.toLowerCase() ||
        row.assignment_version !== input.assignmentVersion)) return false;
    return row.status === "pending" && row.version === (create ? 1 : input.version + 1) &&
      row.title === input.title && row.instructions === input.instructions &&
      row.due_at === input.dueAt && row.proof === "";
  }
  // Unlike the JSONB journal, RETURNING gives pg a Date serialized by Next.
  return storedTaskInstructions(row.title, row.instructions) &&
    validTaskTime(row.due_at) && new Date(row.due_at).toISOString() === row.due_at &&
    row.version === input.version && row.shift_id === input.shiftId.toLowerCase() &&
    row.status === (input.action === "complete" ? "completed" : "acknowledged") &&
    row.proof === (input.proof ?? "");
}

function completeJson(headers) {
  // A partial representation can itself be syntactically valid JSON.
  if (!headers || headers.has("content-range")) return false;
  const type = headers.get("content-type")?.trim();
  return /^application\/json(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:utf-8|"utf-8"))?$/i.test(type);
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
  if (change && (status === 400 || status === 422)) return { kind: "invalid" };
  if (status !== (change?.action === "create" ? 201 : 200) || !completeJson(response.headers)) {
    return { kind: change ? "uncertain" : "unavailable" };
  }
  const body = await response.json();
  if (!change) {
    const readAt = response.headers.get("X-Task-Read-At");
    const visibleUntil = response.headers.get("X-Task-Visible-Until");
    return { kind: "page", data: body, ...(readAt === null ? {} : { readAt }),
      ...(visibleUntil === null ? {} : { visibleUntil }) };
  }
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
