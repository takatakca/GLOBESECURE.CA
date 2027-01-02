import { NextResponse } from "next/server";
import { readJsonBody, bodyFailure } from "../../../../lib/read-json.mjs";
import { getSession } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { requestIsSameSite } from "../../../../lib/origin.mjs";
import { validPublication } from "../../../../lib/reports.mjs";
import { hasRole } from "../../../../lib/roles.mjs";
export const runtime = "nodejs";
const privateHeaders = { "Cache-Control": "private, no-store" };

export async function POST(request) {
  const session = await getSession();
  if (!session?.tenant || !session.sub || !hasRole(session, "globesecure_supervisor")) {
    return NextResponse.json({ error: "Accès supervision refusé." }, { status: 403 });
  }
  if (!requestIsSameSite(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  let body;
  try { body = await readJsonBody(request); } catch (error) { const failure = bodyFailure(error); return NextResponse.json({ error: failure.message }, { status: failure.status }); }
  const report = validPublication(body);
  if (!report) return NextResponse.json({ error: "Contenu ou validation de publication invalide." }, { status: 400 });
  const pool = database();
  if (!pool) return NextResponse.json({ error: "Base non configurée." }, { status: 503 });
  const client = await pool.connect().catch(() => null);
  if (!client) return NextResponse.json({ error: "Base inaccessible." }, { status: 503 });
  try {
    await client.query("BEGIN");
    const incident = await client.query("SELECT id,shift_id FROM gs_incidents WHERE id=$1 AND tenant_id=$2", [report.incidentId,session.tenant]);
    if (!incident.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Incident non trouvé pour cette organisation." }, { status: 404 });
    }
    // Only a conflict on this tenant and incident proves prior publication.
    // A different database failure (including an audit failure) proves nothing.
    const published = await client.query(`
      INSERT INTO gs_client_reports (tenant_id,incident_id,title,body,reviewer_sub)
      VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (tenant_id,incident_id) DO NOTHING
      RETURNING id,incident_id,published_at`,
      [session.tenant,incident.rows[0].id,report.title,report.body,session.sub]);
    if (!published.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({
        error: "Un rapport est déjà publié pour cet incident.",
        code: "already_published", incident_id: incident.rows[0].id
      }, { status: 409, headers: privateHeaders });
    }
    await client.query("INSERT INTO gs_audit (shift_id,tenant_id,actor_sub,action) VALUES ($1,$2,$3,'report.publish')", [incident.rows[0].shift_id,session.tenant,session.sub]);
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, report: published.rows[0] }, { status: 201, headers: privateHeaders });
  } catch {
    try { await client.query("ROLLBACK"); } catch {}
    return NextResponse.json({ error: "Publication momentanément indisponible." }, { status: 503 });
  } finally { client.release(); }
}
