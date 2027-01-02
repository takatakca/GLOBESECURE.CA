import { patrolPageSize, validPatrolPage } from "./agent-patrol.mjs";
import { patrolDueStatus, patrolScheduleSelect, patrolScheduleFrom } from "./patrol-schedule.mjs";

const eligible = `
  WHERE p.tenant_id=$1 AND a.agent_sub=$2 AND eligibility.assignment_matches
    AND p.status='scheduled' AND a.status='scheduled'
    AND a.ends_at>=now()-interval '7 days'`;

// Date.parse(Date) first converts to a local string without milliseconds.
// Serialize before calculating the status so both readers see the same instant.
function timestamp(value) {
  return value instanceof Date ? value.toISOString() : value;
}

export async function agentPatrolPage(pool, session, { after, legacy }, clock = Date.now) {
  // Apply identical assignment rules to the anchor and the page in one
  // snapshot. Compare timestamps in Postgres to retain sub-millisecond order.
  const { rows } = await pool.query(`
    WITH anchor AS (
      SELECT p.due_at,p.id ${patrolScheduleFrom} ${eligible} AND p.id=$3::uuid
      UNION ALL
      SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
    )
    SELECT item.* FROM anchor
    LEFT JOIN LATERAL (
      ${patrolScheduleSelect} ${patrolScheduleFrom} ${eligible}
      AND (anchor.id IS NULL OR (p.due_at,p.id)>(anchor.due_at,anchor.id))
      ORDER BY p.due_at,p.id LIMIT $4
    ) item ON true
    ORDER BY item.due_at,item.id`, [session.tenant, session.sub, after, patrolPageSize + 1]);
  if (!rows.length) return null;
  const visible = rows[0].id === null ? [] : rows;
  const more = visible.length > patrolPageSize;
  if (legacy && more) return { overflow: true };
  const now = clock();
  const plans = visible.slice(0, patrolPageSize).map(plan => {
    if (legacy) return { ...plan, display_status: patrolDueStatus(plan, now) };
    if (plan.agent_sub !== session.sub || plan.assignment_matches !== true ||
        plan.status !== "scheduled" || plan.assignment_status !== "scheduled") {
      throw new Error("Affectation de ronde indisponible.");
    }
    const { id, checkpoint_label, site_name, assignment_title, grace_minutes } = plan;
    const due_at = timestamp(plan.due_at);
    const visit_at = timestamp(plan.visit_at);
    const display_status = patrolDueStatus({ ...plan, due_at, visit_at }, now);
    return { id, checkpoint_label, site_name, assignment_title, due_at, grace_minutes, visit_at, display_status };
  });
  const result = { plans, checked_at: new Date(now).toISOString() };
  if (!legacy) {
    result.next_after = more ? plans.at(-1).id : null;
    if (!validPatrolPage(result, after ? [after] : [])) throw new Error("Page de rondes incohérente.");
  }
  return result;
}
