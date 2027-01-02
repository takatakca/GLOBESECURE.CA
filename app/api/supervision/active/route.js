import { NextResponse } from "next/server";
import { getSession, hasRole } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { CONSENT_VERSION } from "../../../../lib/shifts.mjs";
import { activeShiftPageSize, activeShiftParams } from "../../../../lib/active-shifts.mjs";
import { journalPageSize } from "../../../../lib/incident-journal.mjs";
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
  const params = activeShiftParams(new URL(request.url).searchParams);
  if (!params) return reply({ error: "Page de quarts invalide." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Base de données non configurée." }, 503);
  try {
    // Read consent last, immediately before building the response.
    const incidents = await pool.query(
      "SELECT id,category,summary,created_at FROM gs_incidents WHERE tenant_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2",
      [session.tenant, journalPageSize]);
    // The anchor must still be active in this tenant. Compare exact timestamps
    // inside PostgreSQL, with the shift UUID breaking ties.
    const { rows } = await pool.query(`
      WITH anchor AS (
        SELECT started_at,id FROM gs_shifts
        WHERE tenant_id=$1 AND id=$3::uuid AND stopped_at IS NULL
        UNION ALL SELECT NULL::timestamptz,NULL::uuid WHERE $3::uuid IS NULL
      )
      SELECT s.id,s.agent_sub,s.started_at,p.latitude,p.longitude,p.accuracy_m,p.recorded_at
      FROM anchor
      LEFT JOIN LATERAL (
        SELECT id,tenant_id,agent_sub,started_at,tracking_revoked_at,consent_version,consented_at
        FROM gs_shifts
        WHERE tenant_id=$1 AND stopped_at IS NULL
          AND (anchor.id IS NULL OR (started_at,id)<(anchor.started_at,anchor.id))
        ORDER BY started_at DESC,id DESC LIMIT $4
      ) s ON true
      -- Keep the shift visible even if its last position predates renewed consent.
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
      ORDER BY s.started_at DESC,s.id DESC`, [session.tenant, CONSENT_VERSION, params.after, activeShiftPageSize + 1]);
    if (!rows.length) return reply({ error: "Page de quarts indisponible." }, 404);
    const shifts = rows[0].id === null ? [] : rows.slice(0, activeShiftPageSize);
    return reply({
      shifts, incidents: incidents.rows, checkedAt: new Date().toISOString(),
      next_after: rows.length > activeShiftPageSize ? shifts.at(-1).id : null
    });
  } catch {
    return reply({ error: "Données temporairement indisponibles." }, 503);
  }
}
