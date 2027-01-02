function firstPage() {
  return { path: [null], rosterPage: 1, day: "" };
}

export function initialPlanningState() {
  return { owner: {}, query: firstPage(), denied: false, result: null };
}

function closed(error = false) {
  return { owner: {}, query: null, denied: true, result: error ? { error: true } : null };
}

// The owner spans ordinary page changes. A refusal retires the entire
// editor, including a concurrent list read and any late navigation calls.
export function planningState(state, action) {
  if (action.type === "retry") {
    return state.denied && !state.query ? { ...state, query: firstPage(), result: null } : state;
  }
  if (action.type === "read") {
    if (!state.query || action.query !== state.query) return state;
    if (action.result.denied) return closed();
    if (state.denied && !action.result.page) return closed(true);
    return { ...state, denied: false, result: action.result };
  }
  if (state.denied || action.owner !== state.owner) return state;
  if (action.type === "deny") return closed();
  if (action.type === "navigate") {
    return { ...state, query: { ...state.query, ...action.changes }, result: null };
  }
  return state;
}
