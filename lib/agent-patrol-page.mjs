import { patrolPageSize } from "./agent-patrol.mjs";
import { patrolDueStatus, patrolScheduleSelect, patrolScheduleFrom } from "./patrol-schedule.mjs";

const eligible = `
  WHERE p.tenant_id=$1 AND a.agent_sub=$2 AND eligibility.assignment_matches
    AND p.status='scheduled' AND a.status='scheduled'
    AND a.ends_at>=now()-interval '7 days'`;

export async function agentPatrolPage(pool, session, { after, legacy }) {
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
  const now = Date.now();
  const plans = visible.slice(0, patrolPageSize).map(plan => {
    const display_status = patrolDueStatus(plan, now);
    if (legacy) return { ...plan, display_status };
    const { id, checkpoint_label, site_name, assignment_title, due_at, grace_minutes, visit_at } = plan;
    return { id, checkpoint_label, site_name, assignment_title, due_at, grace_minutes, visit_at, display_status };
  });
  const result = { plans, checked_at: new Date(now).toISOString() };
  if (!legacy) result.next_after = more ? plans.at(-1).id : null;
  return result;
}
