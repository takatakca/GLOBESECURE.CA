// Do not auto-resume a visit or a camera. A restored snapshot can arrive
// without a matching pagehide, so both paths invalidate the displayed shift.
export function onPatrolSuspend(suspend, { doc = document, win = window } = {}) {
  const visibility = () => { if (doc.hidden) suspend(); };
  const restore = event => { if (event.persisted) suspend(); };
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
