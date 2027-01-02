import { validAssignmentId as validId } from "./assignments.mjs";
import { matchesPatrolReport } from "./patrol-period.mjs";

const text = value => typeof value === "string" && value.trim().length > 0;
const instant = value => text(value) && Number.isFinite(Date.parse(value));

export function displayableReport(data, period) {
  if (!matchesPatrolReport(data, period) || !instant(data.checked_at)) return false;
  const seen = new Set();
  for (const plan of data.plans) {
    if (!validId(plan?.id) || seen.has(plan.id) || !instant(plan.due_at) ||
        (plan.visit_at !== null && !instant(plan.visit_at)) ||
        ![plan.checkpoint_label, plan.site_name, plan.agent_sub, plan.assignment_title].every(text) ||
        !Number.isInteger(plan.grace_minutes) || plan.grace_minutes < 5 || plan.grace_minutes > 120 ||
        !["upcoming", "due", "overdue", "completed", "cancelled", "suspended", "reschedule"].includes(plan.display_status)) {
      return false;
    }
    seen.add(plan.id);
  }
  return true;
}

export function availablePatrolChoices(assignments, checkpoints, now = Date.now()) {
  if (!Array.isArray(assignments) || !Array.isArray(checkpoints)) return null;
  const available = assignments.filter(item => item?.status === "scheduled" && validId(item.id) &&
    validId(item.site_id) && text(item.title) && text(item.agent_sub) && instant(item.starts_at) &&
    instant(item.ends_at) && Date.parse(item.ends_at) > now);
  const points = checkpoints.filter(item => item?.active === true && validId(item.id) &&
    validId(item.site_id) && text(item.label) && text(item.site_name));
  return { available, points };
}

// Each GET has its own deadline. A stalled picker must not abort a report
// that is still loading, or keep the next visible refresh from starting.
export async function readPatrolJson(path, signal, request = fetch, clock = globalThis) {
  const unavailable = { status: 0 };
  if (!path || signal.aborted) return unavailable;
  const child = new AbortController();
  let interrupt;
  const stopped = new Promise(resolve => {
    interrupt = () => {
      resolve(unavailable);
      child.abort();
    };
  });
  async function read() {
    const response = await request(path, {
      method: "GET", signal: child.signal, cache: "no-store",
      mode: "same-origin", credentials: "same-origin", redirect: "error",
    });
    if (child.signal.aborted || response.redirected) return unavailable;
    if (response.status !== 200) return { status: response.status };
    return { status: 200, data: await response.json() };
  }
  signal.addEventListener("abort", interrupt, { once: true });
  const timer = clock.setTimeout(interrupt, 15000);
  try {
    const result = await Promise.race([read(), stopped]);
    return child.signal.aborted ? unavailable : result;
  } catch {
    return unavailable;
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", interrupt);
  }
}

// One owner per applied period. Ignore late results even if the transport
// ignores abort. pagehide/pageshow also cover back-forward cache restores.
export function watchPatrolReads(load, conceal, doc = document, win = window) {
  let disposed = false;
  let away = false;
  let visible = false;
  let active = null;
  let timer;

  function stop() {
    active?.abort();
    active = null;
  }

  async function refresh() {
    if (disposed || !visible || doc.hidden || away) return;
    stop();
    const controller = new AbortController();
    active = controller;
    try {
      await load(controller.signal);
    } finally {
      if (active === controller) active = null;
    }
  }

  function update() {
    const next = !away && !doc.hidden;
    if (next === visible || disposed) return;
    visible = next;
    if (!visible) {
      win.clearInterval(timer);
      stop();
      conceal();
      return;
    }
    refresh();
    timer = win.setInterval(() => { if (!active) refresh(); }, 60000);
  }

  function leave() { away = true; update(); }
  function returnToPage() { away = false; update(); }
  doc.addEventListener("visibilitychange", update);
  win.addEventListener("pagehide", leave);
  win.addEventListener("pageshow", returnToPage);
  update();
  return {
    refresh,
    dispose() {
      disposed = true;
      win.clearInterval(timer);
      stop();
      doc.removeEventListener("visibilitychange", update);
      win.removeEventListener("pagehide", leave);
      win.removeEventListener("pageshow", returnToPage);
    },
  };
}
