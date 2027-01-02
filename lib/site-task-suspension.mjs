import { assignmentKey } from "./site-task-pages.mjs";

export const taskEditorKey = task => [task.id, task.version, task.shift_id].join(":");

function same(first, second, fields) {
  return !!first && !!second && fields.every(key => Object.hasOwn(first, key) &&
    Object.hasOwn(second, key) && first[key] === second[key]);
}

// Only compare snapshots that passed the full role and page checks. Keep
// unsent fields in the mounted form only while its exact target still exists.
export function canKeepTaskEditor(previous, next, editor, supervisor, selected) {
  if (!editor || !previous || !next) return false;
  if (previous.tasks_scope !== next.tasks_scope) return false;
  const common = ["id", "site_label", "starts_at", "ends_at", "title"];
  if (editor === "create") {
    if (!supervisor || !selected) return false;
    const match = item => assignmentKey(item) === selected;
    return same(previous.assignments?.find(match), next.assignments?.find(match),
      [...common, "agent_sub", "assignment_version"]);
  }
  const match = item => taskEditorKey(item) === editor;
  const before = previous.tasks?.find(match);
  const after = next.tasks?.find(match);
  if (!before?.can_act || !after?.can_act) return false;
  if (before.status !== "acknowledged" && !(supervisor && before.status === "pending")) return false;
  if (!supervisor && (!before.shift_id || !before.shift_started_at)) return false;
  return same(before, after, [...common, "version", "assignment_id", "assignment_title", "status",
    "instructions", "due_at", ...(supervisor ? ["agent_sub"] : ["shift_id", "shift_started_at"])]);
}

// Hide the old DOM and retire ownership synchronously. A pending write
// may already be committed, so the caller must preserve that uncertainty.
export function interruptTaskPanel({ locked, contents, request, writing }) {
  const controller = request.current;
  const uncertain = writing.current;
  locked.current = true;
  if (contents.current) contents.current.hidden = true;
  request.current = null;
  writing.current = false;
  controller?.abort();
  return uncertain;
}

export function onTaskSuspend(suspend, { doc = document, win = window } = {}) {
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
