// The caller holds the task lock through COMMIT. Compare the receipt at
// pg Date precision, then keep the database's full instant in the event.
// Verify INSERT RETURNING values so a suppressed or changed row cannot
// turn an incomplete journal into a successful receipt.
export async function recordTaskJournal(client, session, task, shiftId, action) {
  const result = await client.query(`
    WITH source AS MATERIALIZED (
      SELECT tenant_id,id,version,title,instructions,due_at,proof,clock_timestamp() AS stamp
      FROM gs_site_tasks
      WHERE tenant_id=$1 AND id=$2 AND version=$3 AND status=$7
        AND title=$8 AND instructions=$9 AND proof=$10
        AND date_trunc('milliseconds',due_at,'UTC')=$11::timestamptz
    ), recorded AS (
      INSERT INTO gs_site_task_events
        (tenant_id,task_id,version,actor_sub,shift_id,action,title,instructions,due_at,proof,created_at)
      SELECT tenant_id,id,version,$4::text,$5::uuid,$6::text,title,instructions,due_at,proof,stamp
      FROM source
      RETURNING tenant_id,task_id,version,actor_sub,shift_id,action,title,instructions,due_at,proof,created_at
    ), checked AS (
      SELECT e.tenant_id,e.actor_sub,e.shift_id,e.action,e.created_at
      FROM source t JOIN recorded e ON e.tenant_id=t.tenant_id AND e.task_id=t.id AND e.version=t.version
        AND e.title=t.title AND e.instructions=t.instructions AND e.due_at=t.due_at AND e.proof=t.proof
        AND e.created_at=t.stamp
      WHERE e.actor_sub=$4 AND e.shift_id IS NOT DISTINCT FROM $5::uuid AND e.action=$6
    ), audited AS (
      INSERT INTO gs_audit(tenant_id,actor_sub,shift_id,action,at)
      SELECT tenant_id,actor_sub,shift_id,'task.' || action,created_at FROM checked
      RETURNING tenant_id,actor_sub,shift_id,action,at
    )
    SELECT 1 FROM checked e JOIN audited a
      ON a.tenant_id=e.tenant_id AND a.actor_sub=e.actor_sub
      AND a.shift_id IS NOT DISTINCT FROM e.shift_id
      AND a.action='task.' || e.action AND a.at=e.created_at`,
    [session.tenant, task.id, task.version, session.sub, shiftId, action, task.status,
      task.title, task.instructions, task.proof, task.due_at]);
  if (result.rowCount !== 1) throw new Error("Incomplete site task history");
}
