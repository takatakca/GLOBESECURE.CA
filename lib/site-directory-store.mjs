import { SITE_PAGE_SIZE } from "./site-directory.mjs";

export async function siteDirectoryPage(pool, tenant, { view, after, selected }) {
  // Resolve the cursor, the current page and the selected site in the same
  // snapshot. A missing anchor yields no rows, a valid empty page one null row.
  const { rows } = await pool.query(`
    WITH anchor AS (
      SELECT name,id FROM gs_sites
      WHERE tenant_id=$1 AND id=$2::uuid AND (NOT $3::boolean OR active)
      UNION ALL
      SELECT NULL::text,NULL::uuid WHERE $2::uuid IS NULL
    )
    SELECT item.id,item.name,item.city,item.active,
      CASE WHEN NOT $3::boolean THEN
        to_char(item.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
      END AS version,
      CASE WHEN chosen.id IS NOT NULL THEN json_build_object(
        'id',chosen.id,'name',chosen.name,'city',chosen.city,'active',chosen.active
      ) END AS selected
    FROM anchor
    LEFT JOIN gs_sites chosen ON chosen.tenant_id=$1 AND chosen.id=$4::uuid AND chosen.active
    LEFT JOIN LATERAL (
      SELECT s.id,s.name,s.city,s.active,s.updated_at FROM gs_sites s
      WHERE s.tenant_id=$1 AND (NOT $3::boolean OR s.active)
        AND (anchor.id IS NULL OR (s.name,s.id)>(anchor.name,anchor.id))
      ORDER BY s.name,s.id LIMIT $5
    ) item ON true
    ORDER BY item.name,item.id`, [tenant, after, view === "active", selected, SITE_PAGE_SIZE + 1]);
  if (!rows.length) return null;
  const sites = rows[0].id === null ? [] : rows.slice(0, SITE_PAGE_SIZE)
    .map(({ id, name, city, active, version }) => ({
      id, name, city, active, ...(view === "all" ? { version } : {})
    }));
  return {
    sites,
    next_after: rows.length > SITE_PAGE_SIZE ? sites.at(-1).id : null,
    selected: rows[0].selected
  };
}
