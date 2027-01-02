import { NextResponse } from "next/server";
import { getSession, hasRole } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { journalPageSize, journalParams } from "../../../../lib/incident-journal.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request) {
  const session = await getSession();
  if (!session?.tenant || !session.sub || !hasRole(session, "globesecure_supervisor")) {
    return reply({ error: "Accès supervision refusé." }, 403);
  }
  const params = journalParams(new URL(request.url).searchParams);
  if (!params) return reply({ error: "Date, catégorie ou page invalide." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Journal indisponible." }, 503);
  try {
    // The internal journal includes incidents that already have a separate
    // client report. Do not join the report, the shift or position history.
    // Resolve both local midnights independently. The same interval applies
    // to the anchor and all entries, including on 23- and 25-hour days.
    const { rows } = await pool.query(`
      WITH scope AS NOT MATERIALIZED (
        SELECT id, category, summary, created_at
        FROM gs_incidents WHERE tenant_id=$1 AND ($2::text IS NULL OR category=$2)
          AND ($5::date IS NULL OR (
            created_at >= ($5::date::timestamp AT TIME ZONE 'America/Toronto')
            AND created_at < (($5::date + 1)::timestamp AT TIME ZONE 'America/Toronto')
          ))
      ), anchor AS (
        SELECT id, created_at FROM scope WHERE id=$3::uuid
        UNION ALL SELECT NULL::uuid, NULL::timestamptz WHERE $3::uuid IS NULL
      )
      SELECT item.* FROM anchor
      LEFT JOIN LATERAL (
        SELECT i.id, i.category, i.summary, i.created_at FROM scope i
        WHERE anchor.id IS NULL OR (i.created_at,i.id)<(anchor.created_at,anchor.id)
        ORDER BY i.created_at DESC,i.id DESC LIMIT $4
      ) item ON true
      ORDER BY item.created_at DESC,item.id DESC`,
      [session.tenant, params.category, params.after, journalPageSize + 1, params.day]);
    if (!rows.length) return reply({ error: "Page du journal indisponible." }, 404);
    const incidents = rows[0].id === null ? [] : rows.slice(0, journalPageSize);
    return reply({
      incidents, next_after: rows.length > journalPageSize ? incidents.at(-1).id : null,
      ...(params.day ? { day: params.day } : {})
    });
  } catch {
    return reply({ error: "Journal temporairement indisponible." }, 503);
  }
}
