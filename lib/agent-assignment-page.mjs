import { validAssignmentId } from "./assignments.mjs";
import { validAssignmentDay } from "./assignment-day.mjs";

const pageSize = 100;
const noticeLimit = 10;

export function parseAssignmentPage(params) {
  for (const key of params.keys()) {
    if (!["after", "view", "day"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const after = params.get("after");
  if (after !== null && !validAssignmentId(after)) return null;
  const day = params.get("day");
  if (!params.has("view")) return day === null ? { after } : null;
  if (params.get("view") !== "updates" || (day !== null && !validAssignmentDay(day))) return null;
  return { after: after?.toLowerCase() ?? null, updates: true, ...(day ? { day } : {}) };
}

// Resolve the boundary and read the next page in one statement. If a shift
// has aged out or changed hands, no anchor is visible. A valid anchor with
// no more assignments returns one empty left-join row instead.
const legacyStart = "now()-interval '7 days'";
// A non-UTC database session can cross a clock change. Never widen the
// existing visibility window or include more than 168 elapsed hours.
const agendaStart = `GREATEST(${legacyStart},now()-interval '168 hours')`;
// Add one calendar day before converting to an instant. The first midnight
// is inclusive and the next one exclusive, even on 23- and 25-hour days.
const onDay = `AND ($6::date IS NULL OR (
      a.ends_at > ($6::date::timestamp AT TIME ZONE 'America/Toronto')
      AND a.starts_at < (($6::date + 1)::timestamp AT TIME ZONE 'America/Toronto')
    ))`;
const pageSql = (start, agenda = false) => `
    WITH anchor AS (
      SELECT starts_at,id FROM gs_assignments a
      WHERE tenant_id=$1 AND agent_sub=$2 AND id=$3::uuid
        AND starts_at>=${start} ${agenda ? onDay : ""}
      UNION ALL
      SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
    )
    SELECT ${agenda ? "anchor.id AS page_after," : ""} item.* FROM anchor
    LEFT JOIN LATERAL (
      SELECT a.id,a.title,a.site_label,a.starts_at,a.ends_at,a.status
      FROM gs_assignments a
      WHERE a.tenant_id=$1 AND a.agent_sub=$2 AND a.starts_at>=${start} ${agenda ? onDay : ""}
        AND (anchor.id IS NULL OR (a.starts_at,a.id)>(anchor.starts_at,anchor.id))
      ORDER BY a.starts_at,a.id LIMIT $4
    ) item ON true
    ORDER BY item.starts_at,item.id`;

// Only use the timestamp of the most recent change. All fields come from
// assignments the agent can see now, including those outside this page.
// Keep PostgreSQL timestamp precision until both limits have been applied.
const agendaSql = `
  WITH page AS (${pageSql(agendaStart, true)}), recent AS (
    SELECT a.id,a.title,a.site_label,a.starts_at,a.ends_at,a.status,
      CASE WHEN a.status='cancelled' THEN 'cancelled'
           WHEN revision.changed_at IS NOT NULL THEN 'changed' ELSE 'created' END AS kind,
      CASE WHEN a.status='cancelled' THEN a.cancelled_at
           ELSE COALESCE(revision.changed_at,a.created_at) END AS updated_at
    FROM gs_assignments a
    LEFT JOIN LATERAL (
      SELECT c.changed_at FROM gs_assignment_changes c
      WHERE c.tenant_id=a.tenant_id AND c.assignment_id=a.id
      ORDER BY c.changed_at DESC LIMIT 1
    ) revision ON a.status='scheduled'
    WHERE a.tenant_id=$1 AND a.agent_sub=$2 AND a.starts_at>=${agendaStart}
      AND EXISTS (SELECT 1 FROM page)
  ), notices AS (
    SELECT * FROM recent WHERE updated_at BETWEEN now()-interval '168 hours' AND now()
    ORDER BY updated_at DESC,starts_at,id LIMIT $5
  )
  SELECT false AS notice,now() AS checked_at,page.*,NULL::text AS kind,NULL::timestamptz AS updated_at FROM page
  UNION ALL
  SELECT true,now(),NULL::uuid,notices.* FROM notices
  ORDER BY notice,updated_at DESC,starts_at,id`;

export async function agentAssignmentPage(pool, tenant, subject, after, updates = false, day = null) {
  if (day !== null && (!updates || !validAssignmentDay(day))) return null;
  const args = [tenant, subject, after, pageSize + 1];
  if (updates) args.push(noticeLimit + 1, day);
  const result = await pool.query(updates ? agendaSql : pageSql(legacyStart), args);
  if (!result.rows.length) return null;
  // Notices are global. Only a row from the scoped page query can prove
  // the cursor, including the single left-join row for an empty last page.
  const items = updates ? result.rows.filter(row => row.notice === false) : result.rows;
  if (updates && (!items.length || items.some(row => row.page_after !== after) ||
      (items.length > 1 && items.some(row => row.id === null)))) {
    throw new Error("Repère d’affectation incohérent.");
  }
  const rows = items[0].id === null ? [] : updates ? items.map(assignment) : items;
  const assignments = rows.slice(0, pageSize);
  const page = { assignments, next_after: rows.length > pageSize ? assignments.at(-1).id : null };
  if (!updates) return page;
  const notices = result.rows.filter(row => row.notice);
  return {
    ...page, after: items[0].page_after, ...(day ? { day } : {}),
    checked_at: items[0].checked_at, has_more_updates: notices.length > noticeLimit,
    updates: notices.slice(0, noticeLimit).map(row => ({
      ...assignment(row), kind: row.kind, updated_at: row.updated_at,
    })),
  };
}

function assignment({ id, title, site_label, starts_at, ends_at, status }) {
  return { id, title, site_label, starts_at, ends_at, status };
}
