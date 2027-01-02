import { loadServicePage } from "./service-page.mjs";

// Keep the controller alive after a successful GET. A previously rendered
// handler can then see immediately that its page was retired, even before
// React has rendered the empty list. This watcher never owns a write.
export function watchServicePage(endpoint, query, publish, {
  doc = document, win = window, load = loadServicePage, request,
} = {}) {
  let owner = null;
  let away = false;
  let disposed = false;

  function hide() {
    owner?.abort();
    owner = null;
    publish(null);
  }
  function read() {
    if (disposed || away || doc.hidden || owner) return;
    owner = new AbortController();
    const { signal } = owner;
    function finish(result) {
      if (disposed || signal.aborted || away || doc.hidden) return;
      const value = result ?? { error: "Impossible de charger les demandes. Actualisez la liste." };
      publish({ ...value, query, signal });
    }
    load(endpoint, query, { signal, request }).then(finish, () => finish(null));
  }
  function visibility() {
    if (doc.hidden) hide();
    else read();
  }
  function leave() {
    away = true;
    hide();
  }
  function restore(event) {
    // A restored page may keep all its React state. Never allow a cached
    // snapshot to authorize an action without another server read.
    if (event.persisted && !away && owner) hide();
    away = false;
    read();
  }
  doc.addEventListener("visibilitychange", visibility);
  win.addEventListener("pagehide", leave);
  win.addEventListener("pageshow", restore);
  read();
  return () => {
    disposed = true;
    doc.removeEventListener("visibilitychange", visibility);
    win.removeEventListener("pagehide", leave);
    win.removeEventListener("pageshow", restore);
    owner?.abort();
  };
}
