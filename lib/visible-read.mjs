// Keep each successful read's signal alive while its result is visible.
// Child controls can revoke their selection synchronously on departure.
export function watchVisibleRead(read, publish, { doc = document, win = window } = {}) {
  let owner = null;
  let away = false;
  let disposed = false;

  function retire() {
    if (!owner) return;
    owner.abort();
    owner = null;
    publish(null);
  }
  function resume() {
    if (disposed || away || doc.hidden || owner) return;
    owner = new AbortController();
    const { signal } = owner;
    function finish(value) {
      if (!disposed && !signal.aborted && !away && !doc.hidden) publish({ value, signal });
    }
    Promise.resolve().then(() => signal.aborted ? null : read(signal)).then(finish, () => finish(null));
  }
  function visibility() {
    if (doc.hidden) retire();
    else resume();
  }
  function leave() {
    away = true;
    retire();
  }
  function restore(event) {
    // Some browsers restore a saved snapshot without delivering pagehide.
    if (event.persisted && !away) retire();
    away = false;
    resume();
  }
  doc.addEventListener("visibilitychange", visibility);
  win.addEventListener("pagehide", leave);
  win.addEventListener("pageshow", restore);
  resume();
  return () => {
    disposed = true;
    doc.removeEventListener("visibilitychange", visibility);
    win.removeEventListener("pagehide", leave);
    win.removeEventListener("pageshow", restore);
    owner?.abort();
    owner = null;
  };
}
