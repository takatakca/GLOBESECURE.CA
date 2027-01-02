// Called within the visit transaction, with the site, checkpoint and active
// shift already locked. The caller rolls back on every error or exception.
export async function recordPatrolVisit(client, session, checkpoint, shiftId) {
  const { tenant, sub } = session;
  const { rows: assignments } = await client.query(`
    SELECT id FROM gs_assignments
    WHERE tenant_id=$1 AND agent_sub=$2 AND site_id=$3 AND status='scheduled'
      AND starts_at<=statement_timestamp()+interval '10 minutes'
      AND ends_at>statement_timestamp()
    ORDER BY ends_at DESC,id LIMIT 1 FOR SHARE`, [tenant, sub, checkpoint.site_id]);
  if (!assignments.length) return { error: "assignment" };

  // The lock above can outlive the assignment. Use a new statement's clock,
  // not the transaction start, for eligibility, visit and audit. Keep the
  // timestamp inside PostgreSQL until both writes have consumed it.
  const { rows } = await client.query(`
    WITH active_shift AS (
      SELECT id FROM gs_shifts
      WHERE tenant_id=$1 AND agent_sub=$2 AND id=$3 AND stopped_at IS NULL
        AND started_at<=statement_timestamp()
    ), assignment AS (
      SELECT id FROM gs_assignments
      WHERE tenant_id=$1 AND agent_sub=$2 AND id=$4 AND site_id=$5 AND status='scheduled'
        AND starts_at<=statement_timestamp()+interval '10 minutes'
        AND ends_at>statement_timestamp()
    ), added AS (
      INSERT INTO gs_patrol_visits(tenant_id,agent_sub,shift_id,checkpoint_id,visited_at)
      SELECT $1,$2,active_shift.id,$6::uuid,statement_timestamp() FROM active_shift
      WHERE EXISTS(SELECT 1 FROM assignment)
      ON CONFLICT(tenant_id,shift_id,checkpoint_id) DO NOTHING
      RETURNING id,tenant_id,agent_sub,shift_id,visited_at
    ), logged AS (
      INSERT INTO gs_audit(tenant_id,actor_sub,shift_id,action,at)
      SELECT tenant_id,agent_sub,shift_id,'patrol.visit',visited_at FROM added
      RETURNING at
    )
    SELECT EXISTS(SELECT 1 FROM active_shift) AS shift_ok,
           EXISTS(SELECT 1 FROM assignment) AS assignment_ok,
           (SELECT id FROM added) AS id, (SELECT visited_at FROM added) AS visited_at,
           EXISTS(SELECT 1 FROM logged JOIN added ON logged.at=added.visited_at) AS audited`,
    [tenant, sub, shiftId, assignments[0].id, checkpoint.site_id, checkpoint.id]);
  if (rows.length !== 1) throw new Error("Incomplete visit result");
  const { shift_ok, assignment_ok, id, visited_at, audited } = rows[0];
  if (id !== null || visited_at !== null || audited !== false) {
    if (shift_ok !== true || assignment_ok !== true || !id || !visited_at || audited !== true) {
      throw new Error("Incomplete visit or audit");
    }
    return { visit: { id, visited_at } };
  }
  if (shift_ok === false) return { error: "shift_changed" };
  if (assignment_ok === false) return { error: "assignment" };
  if (shift_ok !== true || assignment_ok !== true) throw new Error("Incomplete eligibility result");

  // A concurrent insert can win the uniqueness check without being visible
  // to the previous statement. Confirm the exact visit in a fresh snapshot.
  const existing = await client.query(`
    SELECT 1 FROM gs_patrol_visits
    WHERE tenant_id=$1 AND agent_sub=$2 AND shift_id=$3 AND checkpoint_id=$4 FOR SHARE`,
    [tenant, sub, shiftId, checkpoint.id]);
  if (existing.rows.length !== 1) throw new Error("Unconfirmed duplicate visit");
  return { error: "already_recorded" };
}
