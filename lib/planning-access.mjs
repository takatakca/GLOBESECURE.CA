function firstPage() {
  return { path: [null], rosterPage: 1, day: "" };
}

export function initialPlanningState() {
  return { owner: {}, query: firstPage(), denied: false, suspended: false, result: null };
}

function closed(suspended = false, error = false) {
  return { owner: {}, query: null, denied: !suspended, suspended, result: error ? { error: true } : null };
}

// Leaving the document can put its live DOM in the browser's history
// cache. A tab switch alone must not destroy an unfinished form.
export function watchPlanningHistory(withdraw, win = window) {
  const restore = event => { if (event.persisted === true) withdraw(); };
  win.addEventListener("pagehide", withdraw);
  win.addEventListener("pageshow", restore);
  return () => {
    win.removeEventListener("pagehide", withdraw);
    win.removeEventListener("pageshow", restore);
  };
}

// The owner spans ordinary page changes. A refusal retires the entire
// editor, including a concurrent list read and any late navigation calls.
export function planningState(state, action) {
  const locked = state.denied || state.suspended;
  if (action.type === "suspend") {
    if (locked && !state.query) return state;
    return closed(!state.denied);
  }
  if (action.type === "retry") {
    if (!locked || state.query || action.owner !== state.owner) return state;
    return { ...state, query: firstPage(), result: null };
  }
  if (action.type === "read") {
    if (!state.query || action.query !== state.query) return state;
    if (action.result.denied) return closed();
    if (locked && !action.result.page) return closed(state.suspended, true);
    return { ...state, denied: false, suspended: false, result: action.result };
  }
  if (locked || action.owner !== state.owner) return state;
  if (action.type === "deny") return closed();
  if (action.type === "navigate") {
    return { ...state, query: { ...state.query, ...action.changes }, result: null };
  }
  return state;
}
