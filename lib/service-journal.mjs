// Both callers own the transaction and acquire the appropriate lock before
// issuing this statement. Keep comparisons at PostgreSQL timestamp precision.
export async function insertServiceRequest(conn, session, data, id) {
  const created = await conn.query(`
    WITH slot AS (
      SELECT COALESCE($6::uuid,gen_random_uuid()) AS id, statement_timestamp() AS stamp
      WHERE (
        SELECT count(*) FROM gs_client_requests
        WHERE tenant_id=$1 AND author_sub=$2
          AND created_at>=statement_timestamp()-interval '24 hours'
      )<10
    ), submitted AS (
      INSERT INTO gs_client_requests
        (tenant_id,author_sub,service,title,description,id,created_at,updated_at)
      SELECT $1,$2,$3,$4,$5,id,stamp,stamp FROM slot
      RETURNING tenant_id,author_sub,id,service,title,description,status,created_at,updated_at
    ), audited AS (
      INSERT INTO gs_audit(tenant_id,actor_sub,action,at)
      SELECT tenant_id,author_sub,'request.submit',created_at FROM submitted
      RETURNING tenant_id,actor_sub,action,at
    )
    SELECT s.id,s.service,s.title,s.description,s.status,s.created_at,s.updated_at,
           a.at IS NOT NULL AS logged
    FROM slot
    LEFT JOIN submitted s ON s.id=slot.id AND s.tenant_id=$1 AND s.author_sub=$2
      AND s.created_at=slot.stamp AND s.updated_at=slot.stamp AND s.status='submitted'
      AND s.service=$3 AND s.title=$4 AND s.description=$5
    LEFT JOIN audited a ON a.tenant_id=s.tenant_id AND a.actor_sub=s.author_sub
      AND a.action='request.submit' AND a.at=s.created_at`,
    [session.tenant, session.sub, data.service, data.title, data.description, id]);

  // Only an empty slot denotes the quota. A skipped insert must roll back
  // and leave the attempt eligible for a later receipt check.
  if (created.rowCount === 0) return null;
  if (created.rowCount !== 1 || created.rows[0].logged !== true) throw new Error("Incomplete request journal");
  const { logged, ...request } = created.rows[0];
  return request;
}

export async function transitionServiceRequest(conn, session, decision) {
  const updated = await conn.query(`
    WITH changed AS (
      UPDATE gs_client_requests
      SET status=$4,reviewer_sub=$5,updated_at=GREATEST(statement_timestamp(),created_at,updated_at)
      WHERE tenant_id=$1 AND id=$2 AND status=$3
      RETURNING tenant_id,id,status,reviewer_sub,updated_at
    ), recorded AS (
      INSERT INTO gs_client_request_events(tenant_id,request_id,actor_sub,action,internal_note,created_at)
      SELECT tenant_id,id,reviewer_sub,$6::text,$7,updated_at FROM changed
      RETURNING tenant_id,request_id,actor_sub,action,internal_note,created_at
    ), audited AS (
      INSERT INTO gs_audit(tenant_id,actor_sub,action,at)
      SELECT tenant_id,actor_sub,'request.' || action,created_at FROM recorded
      RETURNING tenant_id,actor_sub,action,at
    )
    SELECT c.id,c.status,c.updated_at FROM changed c
    JOIN recorded e ON e.tenant_id=c.tenant_id AND e.request_id=c.id AND e.actor_sub=c.reviewer_sub
      AND e.action=$6 AND e.internal_note=$7 AND e.created_at=c.updated_at
    JOIN audited a ON a.tenant_id=e.tenant_id AND a.actor_sub=e.actor_sub
      AND a.action='request.' || e.action AND a.at=e.created_at
    WHERE c.tenant_id=$1 AND c.id=$2 AND c.status=$4 AND c.reviewer_sub=$5`,
    [session.tenant, decision.id, decision.from, decision.status, session.sub, decision.action, decision.note]);
  if (updated.rowCount !== 1) throw new Error("Incomplete decision journal");
  return updated.rows[0];
}
