import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { hasRole } from "../../../../../lib/roles.mjs";
import { validReportId } from "../../../../../lib/reports.mjs";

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
  const incidentId = request.headers.get("X-Report-Incident");
  if (new URL(request.url).searchParams.size || !validReportId(incidentId)) {
    return reply({ error: "Référence d’incident invalide." }, 400);
  }
  const pool = database();
  if (!pool) return reply({ error: "Vérification indisponible." }, 503);
  try {
    // Existence is the only fact a lost receipt can establish. Another
    // reviewer may have published a different document for this incident.
    const { rows } = await pool.query(`
      SELECT i.id AS incident_id, r.published_at FROM gs_incidents i
      LEFT JOIN gs_client_reports r ON r.tenant_id=i.tenant_id AND r.incident_id=i.id
      WHERE i.tenant_id=$1 AND i.id=$2`, [session.tenant, incidentId]);
    if (!rows.length) return reply({ error: "Incident introuvable." }, 404);
    const { incident_id, published_at } = rows[0];
    return reply(published_at === null ? { incident_id, published: false } : { incident_id, published: true, published_at });
  } catch {
    return reply({ error: "Vérification indisponible." }, 503);
  }
}
