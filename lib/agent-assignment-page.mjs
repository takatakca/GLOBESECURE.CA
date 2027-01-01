import { validAssignmentId } from "./assignments.mjs";

const pageSize = 100;

export function parseAssignmentPage(params) {
  const keys = Array.from(params.keys());
  if (!keys.length) return { after: null };
  const after = params.get("after");
  if (keys.length !== 1 || keys[0] !== "after" || !validAssignmentId(after)) return null;
  return { after };
}

// Resolve the boundary and read the next page in one statement. If a shift
// has aged out or changed hands, no anchor is visible. A valid anchor with
// no more assignments returns one empty left-join row instead.
export async function agentAssignmentPage(pool, tenant, subject, after) {
  const result = await pool.query(`
    WITH anchor AS (
      SELECT starts_at,id FROM gs_assignments
      WHERE tenant_id=$1 AND agent_sub=$2 AND id=$3::uuid
        AND starts_at>=now()-interval '7 days'
      UNION ALL
      SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
    )
    SELECT item.* FROM anchor
    LEFT JOIN LATERAL (
      SELECT a.id,a.title,a.site_label,a.starts_at,a.ends_at,a.status
      FROM gs_assignments a
      WHERE a.tenant_id=$1 AND a.agent_sub=$2 AND a.starts_at>=now()-interval '7 days'
        AND (anchor.id IS NULL OR (a.starts_at,a.id)>(anchor.starts_at,anchor.id))
      ORDER BY a.starts_at,a.id LIMIT $4
    ) item ON true
    ORDER BY item.starts_at,item.id`, [tenant, subject, after, pageSize+1]);
  if (!result.rows.length) return null;
  const rows = result.rows[0].id === null ? [] : result.rows;
  const assignments = rows.slice(0, pageSize);
  return { assignments, next_after: rows.length > pageSize ? assignments.at(-1).id : null };
}
