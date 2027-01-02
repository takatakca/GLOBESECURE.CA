import { validTaskTime } from "./site-task-history.mjs";

// Measure from before the GET. Subtracting the entire round trip is
// deliberately conservative. No agreement between the device's time
// zone or absolute clock and the server's clock is required.
function beginRead({ now = Date.now, monotonic = () => performance.now() } = {}) {
  const start = now();
  const tick = monotonic();
  return (server, end) => {
    // Wall time covers sleep on devices whose monotonic clock pauses.
    // A backwards correction must never restore an expired page.
    let elapsed = 0;
    let lastTick = tick;
    return () => {
      const current = monotonic();
      elapsed = Math.max(elapsed + Math.max(0, current - lastTick), now() - start);
      lastTick = current;
      return Number.isFinite(elapsed) ? Math.max(0, end - server - elapsed) : 0;
    };
  };
}

function canonical(time) {
  return validTaskTime(time) && new Date(time).toISOString() === time;
}

export function beginAgentTaskRead(clock) {
  const windowFor = beginRead(clock);
  return (tasks, readAt) => {
    if (!Array.isArray(tasks)) return () => 0;
    if (!tasks.length) return () => Infinity;
    if (!canonical(readAt)) return () => 0;
    const server = Date.parse(readAt);
    let end = Infinity;
    for (const row of tasks) {
      if (!validTaskTime(row?.starts_at) || !validTaskTime(row.ends_at) ||
          Date.parse(row.starts_at) > server || Date.parse(row.ends_at) <= server) return () => 0;
      end = Math.min(end, Date.parse(row.ends_at));
    }
    return windowFor(server, end);
  };
}

export function beginSupervisorTaskRead(clock) {
  const windowFor = beginRead(clock);
  return (data, readAt, visibleUntil) => {
    if (!Array.isArray(data?.tasks) || !Array.isArray(data.assignments)) return () => 0;
    if (!data.tasks.length && !data.assignments.length) return () => Infinity;
    if (!canonical(readAt) || !canonical(visibleUntil)) return () => 0;
    const server = Date.parse(readAt);
    const end = Date.parse(visibleUntil);
    if (end <= server) return () => 0;
    for (const row of data.assignments) {
      if (!validTaskTime(row?.ends_at) || end > Date.parse(row.ends_at)) return () => 0;
    }
    for (const row of data.tasks) {
      if (!validTaskTime(row?.ends_at) || typeof row.can_act !== "boolean") return () => 0;
      // The exact historical cutoff comes from PostgreSQL. This outer
      // bound permits a clock change during its 14 calendar days.
      const limit = Date.parse(row.ends_at) + (row.can_act ? 0 : 15 * 86400000);
      if (end > limit) return () => 0;
    }
    return windowFor(server, end);
  };
}

// Recover server time from the same conservative window used to withdraw
// the supervisor panel. Never fall back to the device's absolute clock.
export function supervisorTaskTime(visibleUntil, remaining) {
  if (!canonical(visibleUntil) || typeof remaining !== "function") return NaN;
  const left = remaining();
  return Number.isFinite(left) && left > 0 ? Math.ceil(Date.parse(visibleUntil) - left) : NaN;
}

export function watchTaskWindow(remaining, expire, {
  clock = globalThis, doc = document, win = window
} = {}) {
  let active = true;
  let timer;
  function stop() {
    active = false;
    if (timer !== undefined) clock.clearTimeout(timer);
    doc.removeEventListener("visibilitychange", check);
    doc.removeEventListener("resume", check);
    win.removeEventListener("focus", check);
    win.removeEventListener("pageshow", check);
  }
  function check() {
    if (!active) return;
    if (timer !== undefined) clock.clearTimeout(timer);
    timer = undefined;
    const ms = remaining();
    if (ms === Infinity) return stop();
    if (!(ms > 0)) {
      stop();
      expire();
      return;
    }
    timer = clock.setTimeout(check, Math.min(Math.ceil(ms), 2147483647));
  }
  doc.addEventListener("visibilitychange", check);
  doc.addEventListener("resume", check);
  win.addEventListener("focus", check);
  win.addEventListener("pageshow", check);
  check();
  return stop;
}
