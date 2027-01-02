import { validSiteId } from "./sites.mjs";
import { validCheckpointId } from "./patrol.mjs";

export const CHECKPOINT_PAGE_SIZE = 200;
// Shared by the directory, locked comparison and write receipts.
export const checkpointVersionSql = `to_char(c.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS version`;

export function parseDirectoryQuery(params) {
  const seen = new Set();
  for (const key of params.keys()) {
    if (!["after", "siteId"].includes(key) || seen.has(key)) return null;
    seen.add(key);
  }
  const siteId = params.get("siteId");
  const after = params.get("after");
  if (siteId !== null && !validSiteId(siteId)) return null;
  if (after !== null && !validCheckpointId(after)) return null;
  return { siteId, after };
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
    `SELECT c.id,c.label,c.site_id,s.name AS site_name,c.active,c.created_at,${checkpointVersionSql}
     ${directory}
       AND ($3::timestamptz IS NULL OR (c.created_at,c.id)<($3::timestamptz,$4::uuid))
     ORDER BY c.created_at DESC,c.id DESC LIMIT $5`,
    [...scope, boundary, after, CHECKPOINT_PAGE_SIZE + 1]
  );
  return checkpointPage(result.rows);
}
