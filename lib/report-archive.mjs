import { validReportPeriod } from "./report-period.mjs";
import { archivePageSize as pageSize, isArchiveId } from "./report-page.mjs";

// Search text is sent only on an explicit search, in an encoded HTTP header.
// Reject malformed searches rather than returning an unfiltered archive.
export function parseReportArchive(params, encodedTitle, from = null, to = null) {
  const keys = [...params.keys()];
  const after = params.get("after");
  if (keys.length && (keys.length !== 1 || keys[0] !== "after" || !isArchiveId(after))) return null;
  if ((from !== null || to !== null) && !validReportPeriod(from, to)) return null;
  const period = from === null ? {} : { from, to };
  if (encodedTitle === null) return { after, title: null, ...period };

  // encodeURIComponent uses at most twelve ASCII characters per code point.
  // A raw comma indicates multiple header values combined by the HTTP layer.
  if (typeof encodedTitle !== "string" || encodedTitle.length > 140 * 12 ||
      /[^a-zA-Z0-9_.!~*'()%-]/.test(encodedTitle)) return null;
  let value;
  try {
    value = decodeURIComponent(encodedTitle);
  } catch {
    return null;
  }
  if (/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(value)) return null;
  const title = value.trim().normalize("NFC");
  if (!title || [...title].length > 140) return null;
  return { after, title, ...period };
}

export async function readReportArchive(pool, tenant, { after, title, from = null, to = null }, { indexOnly = false } = {}) {
  if ((from !== null || to !== null) && !validReportPeriod(from, to)) return null;
  // Only reviewed publications are eligible. Search and pagination use the
  // same tenant, period and title when validating the previous row. Convert
  // both local midnights separately to include 23- and 25-hour days.
  // strpos treats % and _ literally. ICU also folds accented capitals when
  // PostgreSQL runs under the C locale (see migration 012).
  const result = await pool.query(`
    WITH visible AS NOT MATERIALIZED (
      SELECT id,title,${indexOnly ? "" : "body,"}published_at FROM gs_client_reports
      WHERE tenant_id=$1 AND ($2::text IS NULL OR
        strpos(lower(normalize(title, NFC) COLLATE "und-x-icu"),
               lower($2::text COLLATE "und-x-icu")) > 0)
        AND ($5::date IS NULL OR (
          published_at >= ($5::date::timestamp AT TIME ZONE 'America/Toronto')
          AND published_at < (($6::date + 1)::timestamp AT TIME ZONE 'America/Toronto')
        ))
    ), anchor AS (
      SELECT published_at,id FROM visible WHERE id=$3::uuid
      UNION ALL SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
    )
    SELECT report.* FROM anchor
    LEFT JOIN LATERAL (
      SELECT v.* FROM visible v
      WHERE anchor.id IS NULL OR (v.published_at,v.id)<(anchor.published_at,anchor.id)
      ORDER BY v.published_at DESC,v.id DESC LIMIT $4
    ) report ON true
    ORDER BY report.published_at DESC,report.id DESC`,
    [tenant, title, after, pageSize + 1, from, to]);
  // A missing anchor and an empty page are distinct outcomes of the left join.
  if (!result.rows.length) return null;
  const reports = result.rows[0].id === null ? [] : result.rows.slice(0, pageSize);
  return { reports, next_after: result.rows.length > pageSize ? reports.at(-1).id : null };
}
