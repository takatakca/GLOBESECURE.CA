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

// Called only with a complete, validated report. Never trim or rearrange the
// underlying snapshot, which also supplies the full-period CSV verification.
export function patrolView(plans, status = "all", page = 1) {
  const counts = Object.fromEntries(Object.keys(patrolLabels).map(key => [key, 0]));
  counts.all = plans.length;
  const matches = [];
  for (const plan of plans) {
    const key = plan.display_status;
    if (Object.hasOwn(patrolLabels, key)) counts[key]++;
    if (status === "all" || (Object.hasOwn(patrolLabels, status) && status === key)) matches.push(plan);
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
