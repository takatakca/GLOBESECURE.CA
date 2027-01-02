import { agendaPath, validAgentAgenda } from "./agent-agenda.mjs";

// One lifetime for a single cursor path. A hidden or cached document must
// reacquire the page and its notices together before either can reappear.
export function watchAgentAgenda(path, publish, {
  doc = document, win = window, request = fetch, minimumCheckedAt = null, day = null,
} = {}) {
  const requested = Array.isArray(path) ? path.slice() : null;
  const url = agendaPath(requested, day);
  let disposed = false;
  let away = false;
  let watching = false;
  let active = null;
  let interval;
  let checked = minimumCheckedAt;

  function stop() {
    if (!active) return;
    const work = active;
    active = null;
    win.clearTimeout(work.timer);
    work.controller.abort();
  }

  async function read() {
    if (disposed || away || doc.hidden || !watching || active) return;
    if (!url) {
      publish({ error: "Parcours invalide. Revenez à la première page." });
      return;
    }
    const work = { controller: new AbortController() };
    active = work;
    const current = () => active === work && !doc.hidden && !away && !disposed;
    work.timer = win.setTimeout(() => {
      if (active !== work) return;
      stop();
      if (!doc.hidden) publish({ error: "Lecture trop longue. Actualisez vos affectations." });
    }, 15000);
    try {
      const response = await request(url, {
        method: "GET", signal: work.controller.signal, cache: "no-store",
        mode: "same-origin", credentials: "same-origin", redirect: "error",
      });
      if (!current()) return;
      if (response.redirected) throw new Error();
      if (response.status === 401 || response.status === 403) {
        // Only a newly requested watcher may resume after access loss.
        disposed = true;
        watching = false;
        win.clearInterval(interval);
        stop();
        publish({ denied: true });
        return;
      }
      if (response.status === 404) {
        publish({ error: "Cette page n’est plus disponible. Revenez à la première page." });
        return;
      }
      if (response.status !== 200 || response.headers.has("content-range") ||
          response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new Error();
      }
      const page = await response.json();
      if (!current()) return;
      if (!validAgentAgenda(page, requested, day) || (checked && page.checked_at < checked)) throw new Error();
      checked = page.checked_at;
      publish({ page });
    } catch {
      if (current()) publish({ error: "Lecture impossible. Actualisez vos affectations." });
    } finally {
      if (active === work) stop();
    }
  }

  function suspend() {
    watching = false;
    win.clearInterval(interval);
    stop();
    publish(null);
  }
  function update() {
    if (disposed) return;
    if (away || doc.hidden) {
      if (watching) suspend();
      return;
    }
    if (watching) return;
    watching = true;
    read();
    interval = win.setInterval(read, 60000);
  }
  function leave() { away = true; update(); }
  function restore(event) {
    if (event.persisted && watching) suspend();
    away = false;
    update();
  }
  doc.addEventListener("visibilitychange", update);
  win.addEventListener("pagehide", leave);
  win.addEventListener("pageshow", restore);
  update();
  return () => {
    disposed = true;
    win.clearInterval(interval);
    stop();
    win.removeEventListener("pagehide", leave);
    win.removeEventListener("pageshow", restore);
    doc.removeEventListener("visibilitychange", update);
  };
}
