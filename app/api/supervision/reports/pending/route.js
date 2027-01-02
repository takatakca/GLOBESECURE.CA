import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { hasRole } from "../../../../../lib/roles.mjs";
import { pendingCursor, pendingPage, PAGE_SIZE } from "../../../../../lib/pending-reports.mjs";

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
  const cursor = pendingCursor(new URL(request.url).searchParams);
  if (cursor === false) return reply({ error: "Page invalide." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Liste indisponible." }, 503);
  try {
    // Resolve the boundary in PostgreSQL to keep sub-millisecond precision.
    // A recently published row can still anchor the next page. A missing
    // or foreign anchor yields no rows, never a fallback to page one.
    const result = await pool.query(
      `SELECT i.id,i.category,i.created_at,i.summary
         FROM gs_incidents i
        WHERE i.tenant_id=$1 AND ($2::uuid IS NULL OR
          (i.created_at,i.id) < (
            SELECT a.created_at,a.id FROM gs_incidents a
             WHERE a.tenant_id=$1 AND a.id=$2
          ))
          AND NOT EXISTS (
            SELECT 1 FROM gs_client_reports r
             WHERE r.tenant_id=i.tenant_id AND r.incident_id=i.id
          )
        ORDER BY i.created_at DESC,i.id DESC LIMIT $3`,
      [session.tenant, cursor, PAGE_SIZE + 1]);
    return reply(pendingPage(result.rows, cursor));
  } catch {
    return reply({ error: "Incidents temporairement indisponibles." }, 503);
  }
}
