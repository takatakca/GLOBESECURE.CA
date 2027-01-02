function wallTime(clock) {
  return typeof clock.now === "function" ? clock.now() : Date.now();
}

function retryMessage(at) {
  const local = new Date(Math.ceil(at / 1000) * 1000).toLocaleTimeString("fr-CA", {
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  return "Limite atteinte. Vous pourrez réessayer à " + local + " (heure locale).";
}

// Only called for a bounded Retry-After in seconds. The initial civil time
// is a display hint. A device clock adjustment must not unlock the sender.
export function retryPause(seconds, clock = globalThis) {
  const now = typeof clock.performance?.now === "function"
    ? () => clock.performance.now() : () => wallTime(clock);
  const duration = seconds * 1000;
  const end = now() + duration;
  const retryAt = wallTime(clock) + duration;
  let left = duration;
  function remaining() {
    const ms = end - now();
    if (Number.isFinite(ms)) left = Math.min(left, Math.max(0, Math.ceil(ms)));
    return left;
  }
  return Object.freeze({ ok: false, retryAt, message: retryMessage(retryAt), remaining });
}

// Share the sender's interval. On return from the background, account for
// elapsed time and update the local-time hint without submitting the form.
export function watchRetry(pause, show, ready, { clock = globalThis, win = window, doc = document } = {}) {
  let active = true;
  let timer;
  let target = pause.retryAt;
  let message = pause.message;
  function stop() {
    active = false;
    clock.clearTimeout(timer);
    win.removeEventListener("pageshow", refresh);
    win.removeEventListener("focus", refresh);
    doc.removeEventListener("visibilitychange", refresh);
    doc.removeEventListener("resume", refresh);
  }
  function refresh() {
    if (!active) return;
    clock.clearTimeout(timer);
    const left = pause.remaining();
    if (left === 0) {
      stop();
      ready();
      return;
    }
    if (doc.hidden) return;
    // Ignore subsecond sampling differences to keep the live region quiet.
    const projected = wallTime(clock) + left;
    if (Math.abs(projected - target) >= 1000) target = projected;
    const next = retryMessage(target);
    if (next !== message) {
      message = next;
      show(message);
    }
    timer = clock.setTimeout(refresh, Math.min(left, 30000));
  }
  win.addEventListener("pageshow", refresh);
  win.addEventListener("focus", refresh);
  doc.addEventListener("visibilitychange", refresh);
  doc.addEventListener("resume", refresh);
  refresh();
  return stop;
}
