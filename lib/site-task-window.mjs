import { validTaskTime } from "./site-task-history.mjs";

// Measure from before the GET. Subtracting the entire round trip is
// deliberately conservative. No agreement between the device's time
// zone or absolute clock and the server's clock is required.
export function beginAgentTaskRead({ now = Date.now, monotonic = () => performance.now() } = {}) {
  const start = now();
  const tick = monotonic();
  return (tasks, readAt) => {
    if (!Array.isArray(tasks)) return () => 0;
    if (!tasks.length) return () => Infinity;
    if (!validTaskTime(readAt) || new Date(readAt).toISOString() !== readAt) return () => 0;
    const server = Date.parse(readAt);
    let end = Infinity;
    for (const row of tasks) {
      if (!validTaskTime(row?.starts_at) || !validTaskTime(row.ends_at) ||
          Date.parse(row.starts_at) > server || Date.parse(row.ends_at) <= server) return () => 0;
      end = Math.min(end, Date.parse(row.ends_at));
    }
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

export function watchAgentTaskWindow(remaining, expire, {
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
