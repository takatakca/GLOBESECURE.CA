import { validAssignmentId as validUuid } from "./assignments.mjs";
import { patrolDueStatus } from "./patrol-schedule.mjs";

export const patrolPageSize = 100;
export const patrolLabels = {
  upcoming: "À venir", due: "À effectuer", overdue: "EN RETARD",
  completed: "Passage enregistré", suspended: "Suspendue"
};

export function patrolPageParams(params) {
  if (!params.size) return { legacy: true, after: null };
  for (const key of params.keys()) {
    if (!["view", "after", "focus"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const after = params.get("after");
  if (params.get("view") !== "page" || (after !== null && !validUuid(after))) return null;
  const focus = params.get("focus");
  if (focus !== null && focus !== "due") return null;
  return { legacy: false, after: after?.toLowerCase() ?? null, ...(focus ? { focus } : {}) };
}

const pageFields = ["checked_at", "plans", "after", "next_after"];
const cardFields = ["id", "site_name", "checkpoint_label", "assignment_title", "due_at",
  "grace_minutes", "visit_at", "display_status"];
const openCardFields = [...cardFields, "valid_for_ms"];

function exact(value, fields) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

function instant(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

function consistentStatus(plan, due, checked) {
  if (plan.display_status === "completed") {
    const visit = instant(plan.visit_at);
    return visit <= checked && visit >= due - 600000 && visit <= due + plan.grace_minutes * 60000;
  }
  // Site and checkpoint activity are private server-side inputs. A
  // suspension cannot be inferred from the eight public fields alone.
  if (plan.visit_at !== null) return false;
  return plan.display_status === "suspended" || plan.display_status === patrolDueStatus({
    due_at: plan.due_at, grace_minutes: plan.grace_minutes,
  }, checked);
}

export function validPatrolPage(page, path, focus = null) {
  if (focus !== null && focus !== "due") return false;
  if (!exact(page, focus ? [...pageFields, "focus"] : pageFields) || (focus && page.focus !== focus) ||
      !Array.isArray(page.plans) || page.plans.length > patrolPageSize ||
      !Array.isArray(path)) return false;
  const checked = instant(page.checked_at);
  if (!Number.isFinite(checked)) return false;
  const seen = new Set();
  for (const cursor of path) {
    if (!validUuid(cursor) || seen.has(cursor.toLowerCase())) return false;
    seen.add(cursor.toLowerCase());
  }
  // Even an empty page must confirm the requested starting point. Neither
  // its timestamp nor the next cursor identifies the page we just read.
  if (page.after !== (path.at(-1)?.toLowerCase() ?? null)) return false;
  let lastTime = -Infinity;
  for (const plan of page.plans) {
    if (!exact(plan, focus ? openCardFields : cardFields) ||
        !validUuid(plan.id) || seen.has(plan.id.toLowerCase())) return false;
    const due = instant(plan.due_at);
    if (!Number.isFinite(due) || due < lastTime || (focus && plan.display_status !== focus) ||
        !Number.isInteger(plan.grace_minutes) || plan.grace_minutes < 5 || plan.grace_minutes > 120 ||
        !consistentStatus(plan, due, checked) ||
        ![plan.site_name, plan.checkpoint_label, plan.assignment_title].every(v => typeof v === "string" && !!v.trim())) return false;
    if (focus && (!Number.isInteger(plan.valid_for_ms) || plan.valid_for_ms <= 0 ||
        plan.valid_for_ms <= due - checked ||
        plan.valid_for_ms > due - checked + plan.grace_minutes * 60000 + 1)) return false;
    seen.add(plan.id.toLowerCase());
    lastTime = due;
  }
  return page.next_after === null ||
    (page.plans.length === patrolPageSize && page.next_after === page.plans.at(-1).id);
}
