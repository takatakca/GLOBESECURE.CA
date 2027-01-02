import { validPatrolPage } from "./agent-patrol.mjs";
import { watchVisibleRead } from "./visible-read.mjs";
import { validAssignmentId } from "./assignments.mjs";

const unavailable = "Programme indisponible. Actualisez la page.";
const missing = "Cette page n’est plus disponible. Revenez au début du programme.";

function patrolUrl(path, focus) {
  if (focus !== null && focus !== "due") return null;
  const cursors = new Set();
  for (const id of path) {
    if (!validAssignmentId(id) || cursors.has(id.toLowerCase())) return null;
    cursors.add(id.toLowerCase());
  }
  const params = new URLSearchParams({ view: "page" });
  if (focus) params.set("focus", focus);
  if (path.length) params.set("after", path.at(-1).toLowerCase());
  return "/api/agent/patrol/schedule?" + params;
}

// A deadline must settle the read even if cancellation is ignored during
// header or body delivery. Never give a late response a publication callback.
async function readPage(url, path, focus, owner, request, win) {
  if (!url) return { error: missing };
  const transport = new AbortController();
  let timer, cancel;
  const interrupted = new Promise(resolve => {
    cancel = () => {
      resolve(null);
      transport.abort();
    };
    owner.addEventListener("abort", cancel, { once: true });
    timer = win.setTimeout(() => {
      resolve({ error: "Lecture trop longue. Actualisez le programme." });
      transport.abort();
    }, 15000);
  });
  async function transfer() {
    const response = await request(url, {
      method: "GET", cache: "no-store", signal: transport.signal,
      credentials: "same-origin", mode: "same-origin", redirect: "error",
    });
    if (transport.signal.aborted || response.redirected) return null;
    if (response.status === 404) return { error: missing };
    if (response.status !== 200 || response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return null;
    }
    const page = await response.json();
    return !transport.signal.aborted && validPatrolPage(page, path, focus) ? { page } : null;
  }
  try {
    return await Promise.race([transfer(), interrupted]);
  } catch {
    return null;
  } finally {
    win.clearTimeout(timer);
    owner.removeEventListener("abort", cancel);
  }
}

export function watchAgentPatrol(path, publish, {
  doc = document, win = window, request = fetch, minimumCheckedAt = null, focus = null,
  monotonic = () => performance.now(), wallTime = Date.now,
} = {}) {
  // Keep URL construction and response checks on the same navigation path
  // even if the caller advances the list during a refresh.
  const requested = path.slice();
  const url = patrolUrl(requested, focus);
  let checked = minimumCheckedAt;
  async function load(signal) {
    // Charge the full round trip, including JSON decoding. Some devices
    // pause the monotonic clock during sleep. Neither clock can add time.
    const start = monotonic(), wall = wallTime();
    const result = await readPage(url, requested, focus, signal, request, win);
    let sleep = 0;
    function elapsed() {
      const running = monotonic() - start;
      sleep = Math.max(sleep, wallTime() - wall - running);
      return Math.ceil(running + sleep);
    }
    return { result, elapsed };
  }
  return watchVisibleRead(load, snapshot => {
    if (!snapshot) return publish(null);
    const { signal, value } = snapshot;
    let expiry = null;
    function cancelExpiry() {
      if (expiry) win.clearTimeout(expiry.timer);
      expiry = null;
    }
    function display(read) {
      cancelExpiry();
      const result = read?.result;
      const page = result?.page;
      if (!page || (checked && page.checked_at < checked)) {
        return publish({ error: result?.error ?? unavailable });
      }
      checked = page.checked_at;
      if (!focus || !page.plans.length) return publish(result);
      let plans = page.plans;
      function update() {
        const age = read.elapsed();
        // Filter the remaining cards only. An adjustment to the device
        // clock must never put a withdrawn control back on screen.
        plans = plans.filter(plan => plan.valid_for_ms > age);
        if (plans.length) {
          const wait = Math.min(...plans.map(plan => plan.valid_for_ms)) - age;
          const pending = {};
          expiry = pending;
          pending.timer = win.setTimeout(() => {
            if (expiry !== pending || signal.aborted || doc.hidden) return;
            expiry = null;
            update();
          }, wait);
        }
        const expired = page.plans.length - plans.length;
        if (!expired) return publish(result);
        const next_after = plans.some(plan => plan.id === page.next_after) ? page.next_after : null;
        publish({ page: { ...page, plans, next_after }, expired });
      }
      update();
    }
    let reading = false;
    const timer = win.setInterval(async () => {
      if (reading || doc.hidden || signal.aborted) return;
      reading = true;
      const next = await load(signal);
      reading = false;
      if (!signal.aborted && !doc.hidden) display(next);
    }, 60000);
    signal.addEventListener("abort", () => {
      win.clearInterval(timer);
      cancelExpiry();
    }, { once: true });
    display(value);
  }, { doc, win });
}
