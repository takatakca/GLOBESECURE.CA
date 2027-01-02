import { VISIT_LIMIT } from "./patrol-history.mjs";

export function publicVisit({ id, visited_at, label, site_name }) {
  return { id, visited_at: visited_at instanceof Date ? visited_at.toISOString() : visited_at, label, site_name };
}

export async function readShiftVisits(pool, { tenant, sub }, { shiftId, after }) {
  // Resolve the open shift, anchor and page together. An old checkpoint may
  // be inactive now. Its recorded visit still belongs to the original shift.
  const { rows } = await pool.query(`
    WITH mine AS NOT MATERIALIZED (
      SELECT v.id,v.visited_at,c.label,s.name AS site_name
      FROM gs_patrol_visits v
      JOIN gs_patrol_checkpoints c ON c.tenant_id=v.tenant_id AND c.id=v.checkpoint_id
      JOIN gs_sites s ON s.tenant_id=c.tenant_id AND s.id=c.site_id
      WHERE v.tenant_id=$1 AND v.agent_sub=$2 AND v.shift_id=$3
    )
    SELECT ($4::uuid IS NULL OR anchor.id IS NOT NULL) AS valid_anchor,item.*
    FROM gs_shifts duty
    LEFT JOIN mine anchor ON anchor.id=$4
    LEFT JOIN LATERAL (
      SELECT v.* FROM mine v
      WHERE $4::uuid IS NULL OR (v.visited_at,v.id)<(anchor.visited_at,anchor.id)
      ORDER BY v.visited_at DESC,v.id DESC LIMIT $5
    ) item ON true
    WHERE duty.tenant_id=$1 AND duty.agent_sub=$2 AND duty.id=$3 AND duty.stopped_at IS NULL
    ORDER BY item.visited_at DESC,item.id DESC`,
    [tenant, sub, shiftId, after, VISIT_LIMIT + 1]);
  if (!rows.length) return { error: "shift_changed" };
  if (!rows[0].valid_anchor) return { error: "page_missing" };
  const visits = rows[0].id === null ? [] : rows.slice(0, VISIT_LIMIT).map(publicVisit);
  return { shiftId, after, visits, next_after: rows.length > VISIT_LIMIT ? visits.at(-1).id : null };
}
