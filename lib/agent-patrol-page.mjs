import { patrolPageSize, validPatrolPage } from "./agent-patrol.mjs";
import { patrolDueStatus, patrolScheduleSelect, patrolScheduleFrom } from "./patrol-schedule.mjs";

const eligible = `
  WHERE p.tenant_id=$1 AND a.agent_sub=$2 AND eligibility.assignment_matches
    AND p.status='scheduled' AND a.status='scheduled'
    AND a.ends_at>=now()-interval '7 days'`;

// "Due" in the complete history can outlast an assignment. Only show a
// still-open visit window here. Use one instant for both SQL predicates
// and the response, without rounding the stored due time or the cursor.
const openWindow = `
    AND c.active AND s.active AND hit.visited_at IS NULL
    AND p.created_at <= $5::timestamptz AND a.ends_at > $5::timestamptz
    AND p.due_at <= $5::timestamptz + interval '10 minutes'
    AND p.due_at >= $5::timestamptz - (p.grace_minutes * interval '1 minute')`;

// First invalid millisecond, measured from the same instant as openWindow.
// Assignment ends are exclusive, while the last instant of grace is valid.
// Round in PostgreSQL before converting timestamps to JS milliseconds.
const remainingWindow = `,
  LEAST(
    ceil(extract(epoch FROM (a.ends_at - $5::timestamptz)) * 1000),
    floor(extract(epoch FROM (p.due_at - $5::timestamptz)) * 1000)
      + p.grace_minutes * 60000 + 1
  )::integer AS valid_for_ms`;

// Date.parse(Date) first converts to a local string without milliseconds.
// Serialize before calculating the status so both readers see the same instant.
function timestamp(value) {
  return value instanceof Date ? value.toISOString() : value;
}

export async function agentPatrolPage(pool, session, { after, legacy, focus = null }, clock = Date.now) {
  if (focus !== null && (legacy || focus !== "due")) return null;
  const checked = focus ? clock() : null;
  const scope = focus ? eligible + openWindow : eligible;
  const params = [session.tenant, session.sub, after, patrolPageSize + 1];
  if (focus) params.push(new Date(checked).toISOString());
  // Apply identical assignment rules to the anchor and the page in one
  // snapshot. Compare timestamps in Postgres to retain sub-millisecond order.
  const { rows } = await pool.query(`
    WITH anchor AS (
      SELECT p.due_at,p.id ${patrolScheduleFrom} ${scope} AND p.id=$3::uuid
      UNION ALL
      SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
    )
    SELECT item.*${legacy ? "" : ", anchor.id AS page_after"} FROM anchor
    LEFT JOIN LATERAL (
      ${patrolScheduleSelect}${focus ? remainingWindow : ""} ${patrolScheduleFrom} ${scope}
      AND (anchor.id IS NULL OR (p.due_at,p.id)>(anchor.due_at,anchor.id))
      ORDER BY p.due_at,p.id LIMIT $4
    ) item ON true
    ORDER BY item.due_at,item.id`, params);
  if (!rows.length) return null;
  // Use the anchor found by the scoped database query, including the
  // sentinel row when an eligible anchor has no remaining visits.
  if (!legacy && (rows.some(row => row.page_after !== after) ||
      (rows[0].id === null && rows.length !== 1))) {
    throw new Error("Repère de ronde incohérent.");
  }
  const visible = rows[0].id === null ? [] : rows;
  const more = visible.length > patrolPageSize;
  if (legacy && more) return { overflow: true };
  const now = checked ?? clock();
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
    const card = { id, checkpoint_label, site_name, assignment_title, due_at, grace_minutes, visit_at, display_status };
    if (focus) card.valid_for_ms = plan.valid_for_ms;
    return card;
  });
  const result = { plans, checked_at: new Date(now).toISOString() };
  if (!legacy) {
    result.after = rows[0].page_after;
    result.next_after = more ? plans.at(-1).id : null;
    if (focus) result.focus = focus;
    if (!validPatrolPage(result, after ? [after] : [], focus)) throw new Error("Page de rondes incohérente.");
  }
  return result;
}
