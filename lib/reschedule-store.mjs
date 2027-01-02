// Call inside the reschedule transaction, after locking the current row,
// checking its revision, and waiting for agent, roster and site locks.
// PostgreSQL now() still refers to BEGIN. Check the original start against
// wall time in the UPDATE itself, without converting it through a JS Date.
export async function updateFutureAssignment(client, tenant, desired, siteLabel) {
  const { rows } = await client.query(`
    UPDATE gs_assignments SET agent_sub=$3,title=$4,site_id=$5,site_label=$6,starts_at=$7,ends_at=$8
    WHERE tenant_id=$1 AND id=$2 AND status='scheduled' AND starts_at>clock_timestamp()
    RETURNING id,agent_sub,title,site_id,site_label,starts_at,ends_at,status`,
    [tenant, desired.assignmentId, desired.agentSub, desired.title, desired.siteId,
      siteLabel, desired.startsAt, desired.endsAt]);
  return rows[0] ?? null;
}
