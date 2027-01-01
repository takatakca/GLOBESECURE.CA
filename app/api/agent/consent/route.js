import { NextResponse } from "next/server";
import { readJsonBody, bodyFailure } from "../../../../lib/read-json.mjs";
import { agentContext, validOrigin, apiError } from "../../../../lib/agent-access";
import { CONSENT_VERSION, validShiftReference } from "../../../../lib/shifts.mjs";
export const runtime = "nodejs";
export async function POST(request) {
  const ctx = await agentContext();
  if (ctx.error) return ctx.error;
  if (!validOrigin(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  let body;
  try { body = await readJsonBody(request); } catch (error) { const failure = bodyFailure(error); return NextResponse.json({ error: failure.message }, { status: failure.status }); }
  const grant = body?.action === "grant" && body.consent === true && body.consentVersion === CONSENT_VERSION;
  if (!validShiftReference(body) || (body.action !== "revoke" && !grant)) {
    return NextResponse.json({ error: "Consentement ou quart invalide." }, { status: 400 });
  }
  const client = await ctx.pool.connect().catch(() => null);
  if (!client) return NextResponse.json({ error: "Base inaccessible." }, { status: 503 });
  try {
    await client.query("BEGIN");
    const active = await client.query(
      `SELECT id FROM gs_shifts WHERE tenant_id=$1 AND agent_sub=$2 AND stopped_at IS NULL
       AND ($3::uuid IS NULL OR id=$3) FOR UPDATE`,
      [ctx.session.tenant, ctx.session.sub, body.shiftId ?? null]);
    if (active.rowCount !== 1) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Quart introuvable ou modifié. Vérifiez votre quart." }, { status: 409 });
    }
    // Date the new consent window after acquiring the lock, not at BEGIN.
    const shiftId = active.rows[0].id;
    const scope = [ctx.session.tenant, ctx.session.sub, shiftId];
    if (body.action === "revoke") {
      await client.query(
        `UPDATE gs_shifts SET tracking_revoked_at=clock_timestamp()
         WHERE tenant_id=$1 AND agent_sub=$2 AND id=$3 AND stopped_at IS NULL`, scope);
    } else {
      await client.query(
        `UPDATE gs_shifts SET tracking_revoked_at=NULL, consent_version=$4, consented_at=clock_timestamp()
         WHERE tenant_id=$1 AND agent_sub=$2 AND id=$3 AND stopped_at IS NULL`, [...scope, CONSENT_VERSION]);
    }
    await client.query(
      "INSERT INTO gs_audit (shift_id,tenant_id,actor_sub,action,at) VALUES ($1,$2,$3,$4,clock_timestamp())",
      [shiftId, ctx.session.tenant, ctx.session.sub, body.action === "revoke" ? "tracking.revoke" : "tracking.grant"]);
    await client.query("COMMIT");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch(e) {
    try { await client.query("ROLLBACK"); } catch {}
    return apiError(e);
  } finally { client.release(); }
}
