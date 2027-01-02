// Presentation only. Use the states verified at checked_at, even when the
// browser's clock would put an upcoming control in a different category.
export const patrolLabels = Object.freeze({
  overdue: "En retard",
  due: "À effectuer",
  reschedule: "À replanifier",
  suspended: "Suspendue",
  upcoming: "À venir",
  completed: "Passage confirmé",
  cancelled: "Annulée",
});

const pageSize = 25;
const localTime = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
});

export function reportTime(iso) {
  return localTime.format(new Date(iso));
}

function graceEnd(plan) {
  return Date.parse(plan.due_at) + plan.grace_minutes * 60000;
}

// Use elapsed time in UTC. Repeated or skipped local hours don't change
// how long the control has been beyond its own grace period.
export function overdueDuration(plan, checkedAt) {
  if (plan.display_status !== "overdue") return null;
  const elapsed = Date.parse(checkedAt) - graceEnd(plan);
  if (!Number.isFinite(elapsed) || elapsed <= 0) return null;
  const minutes = Math.floor(elapsed / 60000);
  if (!minutes) return "moins d’une minute";
  if (minutes < 60) return minutes + " min";
  const hours = Math.floor(minutes / 60);
  return hours + " h" + (minutes % 60 ? " " + String(minutes % 60).padStart(2, "0") + " min" : "");
}

// Called only with a complete, validated report. Never trim or rearrange the
// underlying snapshot, which also supplies the full-period CSV verification.
export function patrolView(plans, status = "all", page = 1, order = "report") {
  const counts = Object.fromEntries(Object.keys(patrolLabels).map(key => [key, 0]));
  counts.all = plans.length;
  const matches = [];
  for (const plan of plans) {
    const key = plan.display_status;
    if (Object.hasOwn(patrolLabels, key)) counts[key]++;
    if (status === "all" || (Object.hasOwn(patrolLabels, status) && status === key)) matches.push(plan);
  }
  // At a shared checked_at, the earliest grace end is the longest delay.
  // Sort only this local list. Equal deadlines keep the report's order.
  if (status === "overdue" && order === "longest") {
    matches.sort((a, b) => graceEnd(a) - graceEnd(b));
  }
  const total = matches.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Number.isInteger(page) ? Math.min(pages, Math.max(1, page)) : 1;
  const offset = (current - 1) * pageSize;
  const rows = matches.slice(offset, offset + pageSize);
  return {
    rows, counts, total, page: current, pages,
    first: total ? offset + 1 : 0, last: offset + rows.length,
  };
}
