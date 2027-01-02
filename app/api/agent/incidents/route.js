import { NextResponse } from "next/server";
import { readJsonBody, bodyFailure } from "../../../../lib/read-json.mjs";
import { agentContext, validOrigin, apiError } from "../../../../lib/agent-access";
import { validIncident } from "../../../../lib/incidents.mjs";
import { incidentPageSize, incidentParams } from "../../../../lib/shift-incidents.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function journalReply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request) {
  const ctx = await agentContext();
  if (ctx.error) return ctx.error;
  const params = incidentParams(new URL(request.url).searchParams);
  if (!params) return journalReply({ error: "Quart ou page invalide." }, 400);
  const { tenant, sub } = ctx.session;
  try {
    if (params.legacy) {
      const recent = await ctx.pool.query(
        "SELECT id,category,summary,created_at FROM gs_incidents WHERE tenant_id=$1 AND agent_sub=$2 ORDER BY created_at DESC,id DESC LIMIT $3",
        [tenant, sub, incidentPageSize]);
      return journalReply({ incidents: recent.rows });
    }
    // Resolve ownership, the page boundary and the records in one snapshot.
    // A closed shift must never fall back to another shift's latest reports.
    const { rows } = await ctx.pool.query(`
      WITH mine AS NOT MATERIALIZED (
        SELECT id,category,summary,created_at FROM gs_incidents
        WHERE tenant_id=$1 AND agent_sub=$2 AND shift_id=$3
      )
      SELECT ($4::uuid IS NULL OR anchor.id IS NOT NULL) AS valid_anchor, item.*
      FROM gs_shifts s
      LEFT JOIN mine anchor ON anchor.id=$4
      LEFT JOIN LATERAL (
        SELECT i.* FROM mine i
        WHERE $4::uuid IS NULL OR (i.created_at,i.id)<(anchor.created_at,anchor.id)
        ORDER BY i.created_at DESC,i.id DESC LIMIT $5
      ) item ON true
      WHERE s.tenant_id=$1 AND s.agent_sub=$2 AND s.id=$3 AND s.stopped_at IS NULL
      ORDER BY item.created_at DESC,item.id DESC`,
      [tenant, sub, params.shiftId, params.after, incidentPageSize + 1]);
    if (!rows.length) return journalReply({ error: "Vérifiez votre quart." }, 409);
    if (!rows[0].valid_anchor) return journalReply({ error: "Page indisponible." }, 404);
    const incidents = rows[0].id === null ? [] : rows.slice(0, incidentPageSize)
      .map(({ id, category, summary, created_at }) => ({ id, category, summary, created_at }));
    return journalReply({ incidents, next_after: rows.length > incidentPageSize ? incidents.at(-1).id : null });
  } catch(e) { return apiError(e); }
}
export async function POST(request) {
  const ctx = await agentContext();
  if (ctx.error) return ctx.error;
  if (!validOrigin(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  let body;
  try { body = await readJsonBody(request); } catch (error) { const failure = bodyFailure(error); return NextResponse.json({ error: failure.message }, { status: failure.status }); }
  const incident = validIncident(body);
  if (!incident) return NextResponse.json({ error: "Vérifiez le quart, la catégorie et la description (20 à 4 000 caractères)." }, { status: 400 });
  const client = await ctx.pool.connect().catch(() => null);
  if (!client) return NextResponse.json({ error: "Base inaccessible." }, { status: 503 });
  try {
    await client.query("BEGIN");
    const active = await client.query(
      `SELECT id FROM gs_shifts WHERE tenant_id=$1 AND agent_sub=$2
       AND stopped_at IS NULL AND ($3::uuid IS NULL OR id=$3) FOR UPDATE`,
      [ctx.session.tenant, ctx.session.sub, incident.shiftId ?? null]);
    if (active.rowCount !== 1) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Le quart ne correspond plus. Vérifiez votre quart avant de signaler un incident." }, { status: 409 });
    }
    const result = await client.query("INSERT INTO gs_incidents (shift_id, tenant_id, agent_sub, category, summary) VALUES ($1,$2,$3,$4,$5) RETURNING id,created_at", [active.rows[0].id, ctx.session.tenant, ctx.session.sub, incident.category, incident.summary]);
    await client.query("INSERT INTO gs_audit (shift_id, tenant_id, actor_sub, action) VALUES ($1,$2,$3,'incident.create')", [active.rows[0].id, ctx.session.tenant, ctx.session.sub]);
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, incident: result.rows[0] }, { status: 201 });
  } catch(e) {
    try { await client.query("ROLLBACK"); } catch {}
    return apiError(e);
  } finally { client.release(); }
}
