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

function placeText(value) {
  return value.normalize("NFD").toLocaleLowerCase("fr-CA").replace(/\p{M}/gu, "")
    .replace(/\s+/gu, " ").trim();
}

// Compare only the two displayed place labels. Never use author, agent,
// assignment or internal identifiers as implicit search fields.
export function selectPatrolPlaces(plans, query) {
  if (typeof query !== "string") return [];
  if (!query.trim()) return plans;
  const target = placeText(query);
  if (!target) return [];
  return plans.filter(plan => placeText(plan.site_name).includes(target) ||
    placeText(plan.checkpoint_label).includes(target));
}

export function clearPatrolPlace(selection) {
  return selection.query ? { ...selection, query: "", page: 1 } : selection;
}

const timeOptions = {
  timeZone: "America/Toronto", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
};
const localTime = new Intl.DateTimeFormat("fr-CA", timeOptions);

export function reportTime(iso) {
  return localTime.format(new Date(iso));
}

function graceEnd(plan) {
  return Date.parse(plan.due_at) + plan.grace_minutes * 60000;
}

const preciseTime = new Intl.DateTimeFormat("fr-CA", {
  ...timeOptions, second: "2-digit", fractionalSecondDigits: 3,
});

export function windowTime(iso) {
  return preciseTime.format(Date.parse(iso));
}

// The due status uses the scheduled tolerance alone. A qualifying visit
// must also fall inside the assignment and follow creation of this plan.
// Keep these annotations local to the verified report, never the CSV.
export function passageWindow(plan, checkedAt) {
  if (plan.display_status !== "due" || plan.assignment_matches === false) return null;
  const checked = Date.parse(checkedAt);
  const opens = Math.max(Date.parse(plan.created_at), Date.parse(plan.starts_at) - 600000,
    Date.parse(plan.due_at) - 600000);
  const assignment = Date.parse(plan.ends_at);
  const grace = graceEnd(plan);
  if (![checked, opens, assignment, grace].every(Number.isFinite)) return null;
  const exclusive = assignment <= grace;
  const until = Math.min(assignment, grace);
  const closed = checked >= assignment || checked > grace || opens >= assignment || opens > grace;
  return {
    state: closed ? "closed" : checked < opens ? "waiting" : "open",
    opens: new Date(opens).toISOString(), until: new Date(until).toISOString(), exclusive,
  };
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
export function patrolView(plans, status = "all", page = 1, order = "report", checkedAt) {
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
  if (status === "due" && order === "closing") {
    const deadlines = new Map();
    for (const plan of matches) {
      const window = passageWindow(plan, checkedAt);
      deadlines.set(plan, window?.state === "open" ? Date.parse(window.until) : Infinity);
    }
    matches.sort((a, b) => deadlines.get(a) === deadlines.get(b) ? 0 : deadlines.get(a) - deadlines.get(b));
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
