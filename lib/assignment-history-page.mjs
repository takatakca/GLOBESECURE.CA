import { historyPageSize, validHistoryPage } from "./assignment-history.mjs";

export async function assignmentHistoryPage(pool, tenant, { id, page, revision }) {
  // One snapshot for membership, append-only revision and rows. The global
  // sequence breaks timestamp ties in SQL and stays out of the response.
  const { rows } = await pool.query(`
    WITH target AS (
      SELECT a.tenant_id, a.id,
        (SELECT count(*)::text FROM gs_assignment_changes c
          WHERE c.tenant_id=a.tenant_id AND c.assignment_id=a.id) AS revision
      FROM gs_assignments a WHERE a.tenant_id=$1 AND a.id=$2
    )
    SELECT t.id AS assignment_id, t.revision, e.actor_sub, e.previous_values, e.current_values, e.changed_at
    FROM target t
    LEFT JOIN LATERAL (
      SELECT id, actor_sub, previous_values, current_values, changed_at
      FROM gs_assignment_changes
      WHERE tenant_id=t.tenant_id AND assignment_id=t.id
      ORDER BY changed_at DESC, id DESC LIMIT $3 OFFSET $4
    ) e ON true
    ORDER BY e.changed_at DESC, e.id DESC`, [tenant, id, historyPageSize, (page - 1) * historyPageSize]);
  if (!rows.length) return null;
  const current = rows[0].revision;
  if (revision !== null && revision !== current) return { stale: true };
  if (page > 1 && BigInt(current) <= BigInt((page - 1) * historyPageSize)) return null;
  if (rows.some(row => row.assignment_id !== id.toLowerCase() || row.revision !== current)) {
    throw Error("Inconsistent assignment history");
  }
  const events = rows[0].changed_at === null ? [] : rows.map(
    ({ actor_sub, previous_values, current_values, changed_at }) =>
      ({ actor_sub, previous_values, current_values,
        changed_at: changed_at instanceof Date ? changed_at.toISOString() : changed_at })
  );
  const result = { assignment_id: rows[0].assignment_id, page, revision: current, events,
    has_more: BigInt(current) > BigInt(page * historyPageSize) };
  // Validate before even the legacy response can serialize stored JSON.
  if (!validHistoryPage(result, { id, page, revision })) throw Error("Invalid assignment history");
  return result;
}
