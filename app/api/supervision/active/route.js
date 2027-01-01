import { NextResponse } from "next/server";
import { getSession, hasRole } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { CONSENT_VERSION } from "../../../../lib/shifts.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const session = await getSession();
  if (!session?.tenant || !session.sub || !hasRole(session, "globesecure_supervisor")) {
    return reply({ error: "Accès supervision refusé." }, 403);
  }
  const pool = database();
  if (!pool) return reply({ error: "Base de données non configurée." }, 503);
  try {
    const incidents = await pool.query(
      "SELECT id,agent_sub,category,summary,created_at FROM gs_incidents WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 30",
      [session.tenant]);
    // Keep the active shift visible without returning any position metadata
    // from before a withdrawal. A grant restarts the window at consented_at.
    const shifts = await pool.query(`
      SELECT s.id,s.agent_sub,s.started_at,p.latitude,p.longitude,p.accuracy_m,p.recorded_at
      FROM gs_shifts s
      LEFT JOIN LATERAL (
        SELECT latitude,longitude,accuracy_m,recorded_at
        FROM gs_positions
        WHERE tenant_id=s.tenant_id AND shift_id=s.id
          AND s.tracking_revoked_at IS NULL AND s.consent_version=$2
          AND s.consented_at BETWEEN s.started_at AND now()
          AND recorded_at BETWEEN s.consented_at AND now()
          AND event_type IN ('start','heartbeat')
        ORDER BY recorded_at DESC,id DESC LIMIT 1
      ) p ON true
      WHERE s.tenant_id=$1 AND s.stopped_at IS NULL
      ORDER BY s.started_at DESC,s.id DESC LIMIT 200`, [session.tenant, CONSENT_VERSION]);
    return reply({ shifts: shifts.rows, incidents: incidents.rows, checkedAt: new Date().toISOString() });
  } catch {
    return reply({ error: "Données temporairement indisponibles." }, 503);
  }
}
