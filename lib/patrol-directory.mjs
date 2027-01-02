import { validSiteId } from "./sites.mjs";
import { validCheckpointId } from "./patrol.mjs";
import { PATROL_ASSIGNMENT_LIMIT, patrolAssignmentPage } from "./patrol-assignments.mjs";

import { CHECKPOINT_PAGE_SIZE } from "./patrol-point-page.mjs";
import { VISIT_PAGE_SIZE, validVisitDay } from "./patrol-visit-page.mjs";
export { CHECKPOINT_PAGE_SIZE };
// Shared by the directory, locked comparison and write receipts.
export const checkpointVersionSql = `to_char(c.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS version`;

export function parseDirectoryQuery(params) {
  const seen = new Set();
  for (const key of params.keys()) {
    if (!["after", "siteId", "view", "day"].includes(key) || seen.has(key)) return null;
    seen.add(key);
  }
  const siteId = params.get("siteId");
  const after = params.get("after");
  const view = params.get("view");
  if (view !== null && !["points", "visits", "assignments"].includes(view)) return null;
  if (view === "assignments" && siteId !== null) return null;
  if (siteId !== null && !validSiteId(siteId)) return null;
  if (after !== null && !validCheckpointId(after)) return null;
  const day = params.get("day");
  if (day !== null) return view === "visits" && validVisitDay(day) ? { siteId, after, view, day } : null;
  return view ? { siteId, after, view } : { siteId, after };
}

// Filter before taking a page. A shift without a usable checkpoint cannot
// supply the scheduling form, even if it appears in the general directory.
export async function readPatrolAssignments(pool, tenant, { after }) {
  const { rows } = await pool.query(`
    WITH eligible AS NOT MATERIALIZED (
      SELECT a.id,a.agent_sub,a.title,a.site_id,s.name AS site_name,a.starts_at,a.ends_at
      FROM gs_assignments a
      JOIN gs_sites s ON s.tenant_id=a.tenant_id AND s.id=a.site_id AND s.active
      WHERE a.tenant_id=$1 AND a.status='scheduled' AND a.ends_at>now()
        AND EXISTS (SELECT 1 FROM gs_patrol_checkpoints c
          WHERE c.tenant_id=a.tenant_id AND c.site_id=a.site_id AND c.active)
    ), anchor AS (
      SELECT starts_at,id FROM eligible WHERE id=$2::uuid
      UNION ALL SELECT NULL::timestamptz,NULL::uuid WHERE $2::uuid IS NULL
    )
    SELECT item.*,
      (SELECT count(*)::text FROM gs_assignment_changes c
        WHERE c.tenant_id=$1 AND c.assignment_id=item.id) AS revision
    FROM anchor
    LEFT JOIN LATERAL (
      SELECT e.* FROM eligible e
      WHERE anchor.id IS NULL OR (e.starts_at,e.id)>(anchor.starts_at,anchor.id)
      ORDER BY e.starts_at,e.id LIMIT $3
    ) item ON true ORDER BY item.starts_at,item.id`,
    [tenant, after, PATROL_ASSIGNMENT_LIMIT + 1]);
  if (!rows.length || (after && rows[0].id === null)) return null;
  const slots = rows[0].id === null ? [] : rows.map(row => ({
    ...row, starts_at: row.starts_at.toISOString(), ends_at: row.ends_at.toISOString(),
  }));
  return patrolAssignmentPage(slots, after);
}

// The extra row establishes whether the next page exists. Never expose it
// or move the cursor beyond the final item displayed to the supervisor.
export function checkpointPage(rows) {
  const checkpoints = rows.slice(0, CHECKPOINT_PAGE_SIZE);
  const next_after = rows.length > CHECKPOINT_PAGE_SIZE ? checkpoints.at(-1).id : null;
  return { checkpoints, next_after };
}

// Resolve the cursor only within the authenticated directory. A site query
// supplies the scheduler and must never offer a disabled site or point.
const directory = `
  FROM gs_patrol_checkpoints c
  JOIN gs_sites s ON s.tenant_id=c.tenant_id AND s.id=c.site_id
  WHERE c.tenant_id=$1 AND ($2::uuid IS NULL OR (c.site_id=$2 AND c.active AND s.active))`;

export async function readCheckpointPage(pool, tenant, { siteId, after }) {
  const scope = [tenant, siteId];
  let boundary = null;
  if (after) {
    // Preserve PostgreSQL microseconds. A JS Date would lose precision when
    // two points are created less than a millisecond apart.
    const anchor = await pool.query(
      "SELECT c.created_at::text AS instant" + directory + " AND c.id=$3",
      [...scope, after]
    );
    if (!anchor.rowCount) return null;
    boundary = anchor.rows[0].instant;
  }
  const result = await pool.query(
    `SELECT c.id,c.label,c.site_id,s.name AS site_name,s.active AS site_active,c.active,c.created_at,${checkpointVersionSql}
     ${directory}
       AND ($3::timestamptz IS NULL OR (c.created_at,c.id)<($3::timestamptz,$4::uuid))
     ORDER BY c.created_at DESC,c.id DESC LIMIT $5`,
    [...scope, boundary, after, CHECKPOINT_PAGE_SIZE + 1]
  );
  return checkpointPage(result.rows);
}

export { VISIT_PAGE_SIZE };

// Historical visits survive checkpoint rotation and site deactivation.
// Keep the anchor and page within the same tenant/site snapshot and leave
// the full-precision (visited_at, id) comparison in PostgreSQL.
// Convert the two local midnights independently. A fixed 24-hour span
// misses the last hour in November and includes the next day in March.
export async function readVisitPage(pool, tenant, { siteId, after, day = null }) {
  const { rows } = await pool.query(`
    WITH visible AS NOT MATERIALIZED (
      SELECT v.id,v.agent_sub,v.visited_at,c.label,c.site_id,s.name AS site_name
      FROM gs_patrol_visits v
      JOIN gs_patrol_checkpoints c ON c.tenant_id=v.tenant_id AND c.id=v.checkpoint_id
      JOIN gs_sites s ON s.tenant_id=c.tenant_id AND s.id=c.site_id
      WHERE v.tenant_id=$1 AND ($2::uuid IS NULL OR c.site_id=$2)
        AND ($5::date IS NULL OR (
          v.visited_at >= ($5::date::timestamp AT TIME ZONE 'America/Toronto')
          AND v.visited_at < (($5::date + 1)::timestamp AT TIME ZONE 'America/Toronto')
        ))
    ), anchor AS (
      SELECT visited_at,id FROM visible WHERE id=$3::uuid
      UNION ALL SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
    )
    SELECT item.* FROM anchor
    LEFT JOIN LATERAL (
      SELECT v.* FROM visible v
      WHERE anchor.id IS NULL OR (v.visited_at,v.id)<(anchor.visited_at,anchor.id)
      ORDER BY v.visited_at DESC,v.id DESC LIMIT $4
    ) item ON true
    ORDER BY item.visited_at DESC,item.id DESC`,
    [tenant, siteId, after, VISIT_PAGE_SIZE + 1, day]);
  // An invalid anchor yields no rows. An empty page yields one null join.
  if (!rows.length) return null;
  const visits = rows[0].id === null ? [] : rows.slice(0, VISIT_PAGE_SIZE);
  return { visits, next_after: rows.length > VISIT_PAGE_SIZE ? visits.at(-1).id : null };
}
