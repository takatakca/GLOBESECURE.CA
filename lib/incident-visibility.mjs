// Restoring a snapshot may occur without a matching pagehide. Never
// redisplay a previous private read or start a new one on visibility alone.
export function onIncidentSuspend(suspend, { doc = document, win = window } = {}) {
  function visibility() { if (doc.hidden) suspend(); }
  function restore(event) { if (event.persisted) suspend(); }
  doc.addEventListener("visibilitychange", visibility);
  win.addEventListener("pagehide", suspend);
  win.addEventListener("pageshow", restore);
  visibility();
  return () => {
    doc.removeEventListener("visibilitychange", visibility);
    win.removeEventListener("pagehide", suspend);
    win.removeEventListener("pageshow", restore);
  };
}
