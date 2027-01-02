import { validAssignmentId as validId } from "./assignments.mjs";
import { parsePatrolSchedule } from "./patrol-schedule.mjs";

const fields = ["id", "assignment_id", "checkpoint_id", "due_at", "grace_minutes", "status"];

function exact(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

// Use the submission instant for the date window, even if the response
// arrives just after the five minute limit for a recent passage.
export function matchesPatrolCreation(input, status, body, now = Date.now()) {
  const expected = parsePatrolSchedule(input, now);
  if (!expected || status !== 201 || !exact(body, ["plan"]) || !exact(body.plan, fields)) return false;
  const plan = body.plan;
  return validId(plan.id) && plan.status === "scheduled" &&
    plan.assignment_id === expected.assignmentId.toLowerCase() &&
    plan.checkpoint_id === expected.checkpointId.toLowerCase() &&
    plan.due_at === expected.dueAt && plan.grace_minutes === expected.graceMinutes;
}

// A timeout ends the wait even if the transport ignores its abort signal.
// The subsequent list read has its own budget and cannot undo a receipt.
async function bounded(work, signal, clock, fallback) {
  if (signal.aborted) return { kind: "aborted" };
  const child = new AbortController();
  let stop;
  const interrupted = new Promise(resolve => {
    stop = () => {
      child.abort();
      resolve(fallback);
    };
  });
  signal.addEventListener("abort", stop, { once: true });
  const timer = clock.setTimeout(stop, 15000);
  try {
    const result = await Promise.race([work(child.signal), interrupted]);
    if (signal.aborted) return { kind: "aborted" };
    return child.signal.aborted ? fallback : result;
  } catch {
    child.abort();
    return signal.aborted ? { kind: "aborted" } : fallback;
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

export async function requestPatrolCreation(input, signal, request = fetch, clock = globalThis, now = Date.now()) {
  if (signal.aborted) return { kind: "aborted" };
  const plan = parsePatrolSchedule(input, now);
  if (!plan) return { kind: "invalid" };
  const uncertain = { kind: "uncertain" };
  return bounded(async child => {
    const response = await request("/api/supervision/patrol/schedule", {
      method: "POST", signal: child, credentials: "same-origin", mode: "same-origin",
      redirect: "error", cache: "no-store", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(plan),
    });
    if (child.aborted || response.redirected) return uncertain;
    const { status } = response;
    if (status === 400 || status === 422) return { kind: "invalid" };
    if (status === 401 || status === 403 || status === 404) return { kind: "denied" };
    if (status === 409) return { kind: "conflict" };
    if (status !== 201) return uncertain;
    const body = await response.json();
    return matchesPatrolCreation(plan, status, body, now) ? { kind: "saved" } : uncertain;
  }, signal, clock, uncertain);
}

export function refreshAfterPatrol(read, signal, clock = globalThis) {
  return bounded(async child => {
    await read(child);
    return { kind: "refreshed" };
  }, signal, clock, { kind: "unavailable" });
}
