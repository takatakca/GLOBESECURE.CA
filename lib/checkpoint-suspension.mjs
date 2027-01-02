export function onCheckpointSuspend(suspend, { doc = document, win = window } = {}) {
  const visibility = () => { if (doc.hidden) suspend(); };
  const restore = event => { if (event.persisted) suspend(); };
  doc.addEventListener("visibilitychange", visibility);
  doc.addEventListener("freeze", suspend);
  win.addEventListener("pagehide", suspend);
  win.addEventListener("pageshow", restore);
  return () => {
    doc.removeEventListener("visibilitychange", visibility);
    doc.removeEventListener("freeze", suspend);
    win.removeEventListener("pagehide", suspend);
    win.removeEventListener("pageshow", restore);
  };
}

export function retireCheckpointPanel({ active, writing, copy, locked }) {
  const request = active.current;
  const uncertain = writing.current;
  locked.current = true;
  active.current = null;
  writing.current = false;
  copy.current = null;
  request?.abort();
  return uncertain;
}

// A clipboard write already handed to the browser cannot be undone.
// Only its original, still visible receipt may report the outcome.
export async function copyCheckpointCode(code, copy, { doc = document, clipboard } = {}) {
  if (doc.hidden || typeof code !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(code)) return null;
  const token = Symbol();
  copy.current = token;
  let result;
  try {
    await (clipboard ?? navigator.clipboard).writeText(code);
    result = "copied";
  } catch {
    result = "failed";
  }
  if (copy.current !== token) return null;
  copy.current = null;
  return doc.hidden ? null : result;
}
