import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { hasRole } from "../../../../../lib/roles.mjs";
import { pendingQuery, pendingPage, PAGE_SIZE } from "../../../../../lib/pending-reports.mjs";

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
  const filters = pendingQuery(new URL(request.url).searchParams);
  if (!filters) return reply({ error: "Page ou filtre invalide." }, 400);
  const { cursor, day, category } = filters;
  const pool = database();
  if (!pool) return reply({ error: "Liste indisponible." }, 503);
  try {
    // Resolve the boundary in PostgreSQL to keep sub-millisecond precision.
    // A recently published row can still anchor the next page. A missing
    // or foreign anchor yields no rows, never a fallback to page one.
    // Convert both local midnights independently for 23- and 25-hour days.
    const result = await pool.query(
      `WITH matching AS NOT MATERIALIZED (
         SELECT id,tenant_id,category,created_at,summary FROM gs_incidents
          WHERE tenant_id=$1 AND ($4::text IS NULL OR category=$4)
            AND ($5::date IS NULL OR (
              created_at >= ($5::date::timestamp AT TIME ZONE 'America/Toronto')
              AND created_at < (($5::date + 1)::timestamp AT TIME ZONE 'America/Toronto')
            ))
       )
       SELECT i.id,i.category,i.created_at,i.summary
         FROM matching i
        WHERE ($2::uuid IS NULL OR
          (i.created_at,i.id) < (
            SELECT a.created_at,a.id FROM matching a WHERE a.id=$2
          ))
          AND NOT EXISTS (
            SELECT 1 FROM gs_client_reports r
             WHERE r.tenant_id=i.tenant_id AND r.incident_id=i.id
          )
        ORDER BY i.created_at DESC,i.id DESC LIMIT $3`,
      [session.tenant, cursor, PAGE_SIZE + 1, category, day]);
    return reply(pendingPage(result.rows, cursor, filters));
  } catch {
    return reply({ error: "Incidents temporairement indisponibles." }, 503);
  }
}
