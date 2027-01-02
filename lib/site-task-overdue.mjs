import { validTaskTime } from "./site-task-history.mjs";

// Use only an already authorized page and the badges from its own timer.
// The index always refers to the full list, never to a filtered rank.
function listedLate(task, supervisor, newlyLate) {
  return (task?.status === "pending" || task?.status === "acknowledged") &&
    (!supervisor || task.can_act === true) &&
    (task.overdue === true || newlyLate?.has(task.id) === true);
}

export function overdueTaskChoices(tasks, supervisor, newlyLate) {
  const choices = [];
  tasks.forEach((task, index) => {
    if (listedLate(task, supervisor, newlyLate)) choices.push({ index, id: task.id, version: task.version });
  });
  return choices;
}

export function overdueTaskTarget(tasks, supervisor, newlyLate, choice) {
  if (!Number.isInteger(choice?.index) || choice.index < 0 || choice.index >= tasks.length) return null;
  const task = tasks[choice.index];
  return listedLate(task, supervisor, newlyLate) && task.id === choice.id && task.version === choice.version
    ? task : null;
}

// Match the two SQL predicates. An agent without an active shift can
// still have overdue work, whereas inactive supervisor rows are history.
function pending(task, supervisor) {
  return task?.overdue === false && (!supervisor || task.can_act === true) &&
    (task.status === "pending" || task.status === "acknowledged") &&
    validTaskTime(task.due_at) && validTaskTime(task.ends_at) &&
    Date.parse(task.due_at) < Date.parse(task.ends_at);
}

// This clock starts on receipt. Unlike the conservative access deadline,
// a late badge must never be advanced by request time or device clock skew.
// Report only local changes, preserving server totals, filters and order.
export function watchTaskOverdue(tasks, supervisor, readAt, onChange, {
  clock = globalThis, monotonic = () => performance.now()
} = {}) {
  if (!Array.isArray(tasks) || !validTaskTime(readAt) ||
      new Date(readAt).toISOString() !== readAt) return () => {};
  const server = Date.parse(readAt);
  const start = monotonic();
  const queue = tasks.filter(task => pending(task, supervisor)).map(task => ({
    id: task.id, late: Date.parse(task.due_at) + 1, end: Date.parse(task.ends_at)
  })).sort((a, b) => a.late - b.late);
  const late = new Set();
  let index = 0;
  let timer;
  let active = true;
  function stop() {
    active = false;
    if (timer !== undefined) clock.clearTimeout(timer);
  }
  function check() {
    if (!active) return;
    timer = undefined;
    const elapsed = monotonic() - start;
    if (!Number.isFinite(elapsed) || elapsed < 0) return stop();
    const now = server + Math.floor(elapsed);
    const previous = late.size;
    while (index < queue.length && queue[index].late <= now) {
      const item = queue[index++];
      if (now < item.end) late.add(item.id);
    }
    if (late.size !== previous) onChange(new Set(late));
    if (active && index < queue.length) {
      timer = clock.setTimeout(check, Math.min(queue[index].late - now, 2147483647));
    }
  }
  check();
  return stop;
}
