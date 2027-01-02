import { validAssignmentId as validUuid } from "./assignments.mjs";

export const patrolPageSize = 100;
export const patrolLabels = {
  upcoming: "À venir", due: "À effectuer", overdue: "EN RETARD",
  completed: "Passage enregistré", suspended: "Suspendue"
};

export function patrolPageParams(params) {
  if (!params.size) return { legacy: true, after: null };
  for (const key of params.keys()) {
    if (!["view", "after"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const after = params.get("after");
  if (params.get("view") !== "page" || (after !== null && !validUuid(after))) return null;
  return { legacy: false, after };
}

const date = value => typeof value === "string" && Number.isFinite(Date.parse(value));
export function validPatrolPage(page, path) {
  if (!date(page?.checked_at) || !Array.isArray(page.plans) || page.plans.length > patrolPageSize) return false;
  const seen = new Set(path);
  let lastTime = -Infinity;
  for (const plan of page.plans) {
    if (!validUuid(plan?.id) || seen.has(plan.id) || typeof plan.display_status !== "string" ||
        !Object.hasOwn(patrolLabels, plan.display_status) || !date(plan.due_at) || Date.parse(plan.due_at) < lastTime ||
        !Number.isInteger(plan.grace_minutes) || plan.grace_minutes < 5 || plan.grace_minutes > 120 ||
        (plan.display_status === "completed" ? !date(plan.visit_at) : plan.visit_at !== null) ||
        ![plan.site_name, plan.checkpoint_label, plan.assignment_title].every(v => typeof v === "string" && !!v.trim())) return false;
    seen.add(plan.id);
    lastTime = Date.parse(plan.due_at);
  }
  return page.next_after === null ||
    (page.plans.length === patrolPageSize && page.next_after === page.plans.at(-1).id);
}
