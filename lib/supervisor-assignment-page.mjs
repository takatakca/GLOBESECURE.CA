import { validAssignmentId } from "./assignments.mjs";

const pageSize = 200;

// Read the current values and revision in one snapshot, within exactly
// the same tenant and date window as the paged supervisor list. No roster.
export async function readAssignmentReview(pool, tenant, id) {
  const { rows } = await pool.query(`
    SELECT a.id,a.agent_sub,a.title,a.site_id,a.site_label,a.starts_at,a.ends_at,a.status,
      (SELECT count(*)::text FROM gs_assignment_changes c
       WHERE c.tenant_id=a.tenant_id AND c.assignment_id=a.id) AS revision
    FROM gs_assignments a
    WHERE a.tenant_id=$1 AND a.id=$2::uuid AND a.ends_at>=now()-interval '14 days'`, [tenant, id]);
  if (!rows.length) return null;
  const row = rows[0];
  return { assignment: { ...row, starts_at: row.starts_at.toISOString(), ends_at: row.ends_at.toISOString() } };
}

export function supervisorPageParams(params) {
  for (const name of params.keys()) {
    if (!["after", "rosterPage"].includes(name) || params.getAll(name).length !== 1) return null;
  }
  const after = params.get("after");
  const raw = params.get("rosterPage") ?? "1";
  if (after !== null && !validAssignmentId(after)) return null;
  if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw) * pageSize)) return null;
  return { after, rosterPage: Number(raw) };
}

export async function supervisorAssignmentPage(pool, tenant, { after, rosterPage }) {
  // A left join distinguishes a missing (including foreign or aged-out)
  // anchor from an existing anchor with no following rows. Keep timestamp
  // comparison in PostgreSQL to avoid losing microseconds between pages.
  const result = await pool.query(`
    WITH anchor AS (
      SELECT starts_at,id FROM gs_assignments
      WHERE tenant_id=$1 AND id=$2::uuid AND ends_at>=now()-interval '14 days'
      UNION ALL
      SELECT NULL::timestamptz,NULL::uuid WHERE $2::uuid IS NULL
    )
    SELECT item.*,
      (SELECT count(*)::text FROM gs_assignment_changes c
        WHERE c.tenant_id=$1 AND c.assignment_id=item.id) AS revision
    FROM anchor
    LEFT JOIN LATERAL (
      SELECT a.id,a.agent_sub,a.title,a.site_label,a.site_id,a.starts_at,a.ends_at,a.status,a.created_at
      FROM gs_assignments a
      WHERE a.tenant_id=$1 AND a.ends_at>=now()-interval '14 days'
        AND (anchor.id IS NULL OR (a.starts_at,a.id)>(anchor.starts_at,anchor.id))
      ORDER BY a.starts_at,a.id LIMIT $3
    ) item ON true
    ORDER BY item.starts_at,item.id`, [tenant, after, pageSize + 1]);
  if (!result.rows.length) return null;
  const rows = result.rows[0].id === null ? [] : result.rows;
  const assignments = rows.slice(0, pageSize);
  // Use page numbers for the directory so agent identities stay out of URLs.
  const roster = await pool.query(`
    SELECT agent_sub,registered_at FROM gs_agent_roster
    WHERE tenant_id=$1 ORDER BY registered_at DESC,agent_sub ASC LIMIT $2 OFFSET $3`,
    [tenant, pageSize + 1, (rosterPage - 1) * pageSize]);
  return {
    assignments, next_after: rows.length > pageSize ? assignments.at(-1).id : null,
    roster: roster.rows.slice(0, pageSize), roster_page: rosterPage,
    roster_has_more: roster.rows.length > pageSize
  };
}
