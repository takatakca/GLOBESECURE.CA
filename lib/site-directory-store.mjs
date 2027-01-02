import { SITE_PAGE_SIZE } from "./site-directory.mjs";

export async function siteDirectoryPage(pool, tenant, { view, after, selected, search = null }) {
  // Resolve the cursor, the current page and the selected site in the same
  // snapshot. A missing anchor yields no rows, a valid empty page one null row.
  const { rows } = await pool.query(`
    WITH visible AS NOT MATERIALIZED (
      SELECT id,name,city,active,updated_at FROM gs_sites
      WHERE tenant_id=$1 AND (NOT $3::boolean OR active)
        AND ($6::text IS NULL OR
          strpos(lower(normalize(name, NFC) COLLATE "und-x-icu"), lower($6::text COLLATE "und-x-icu")) > 0 OR
          strpos(lower(normalize(city, NFC) COLLATE "und-x-icu"), lower($6::text COLLATE "und-x-icu")) > 0)
    ), anchor AS (
      SELECT name,id FROM visible WHERE id=$2::uuid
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
    -- A selected site can be outside the search results, but must still
    -- be active and owned by this tenant in the same snapshot.
    LEFT JOIN gs_sites chosen ON chosen.tenant_id=$1 AND chosen.id=$4::uuid AND chosen.active
    LEFT JOIN LATERAL (
      SELECT s.* FROM visible s
      WHERE anchor.id IS NULL OR (s.name,s.id)>(anchor.name,anchor.id)
      ORDER BY s.name,s.id LIMIT $5
    ) item ON true
    ORDER BY item.name,item.id`, [tenant, after, view === "active", selected, SITE_PAGE_SIZE + 1, search]);
  if (!rows.length) return null;
  const sites = rows[0].id === null ? [] : rows.slice(0, SITE_PAGE_SIZE)
    .map(({ id, name, city, active, version }) => ({
      id, name, city, active, ...(view === "all" ? { version } : {})
    }));
  return {
    ...(search ? { search } : {}),
    sites,
    next_after: rows.length > SITE_PAGE_SIZE ? sites.at(-1).id : null,
    selected: rows[0].selected
  };
}
