import { NextResponse } from "next/server";
import { DEFAULT_JSON_BYTES, readJsonBody, bodyFailure } from "../../../../lib/read-json.mjs";
import { agentContext, validOrigin, apiError } from "../../../../lib/agent-access";
import { INCIDENT_SIZE_CODE, validIncident } from "../../../../lib/incidents.mjs";
import { incidentPageSize, incidentParams, validShiftJournal } from "../../../../lib/shift-incidents.mjs";
import { incidentAttemptId } from "../../../../lib/incident-attempt.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function journalReply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request) {
  const ctx = await agentContext();
  if (ctx.error) return ctx.error;
  const params = incidentParams(new URL(request.url).searchParams, request.headers.get("X-Incident-Category") ?? undefined);
  if (!params) return journalReply({ error: "Quart, catégorie ou page invalide." }, 400);
  const { tenant, sub } = ctx.session;
  try {
    if (params.legacy) {
      const recent = await ctx.pool.query(
        "SELECT id,category,summary,created_at FROM gs_incidents WHERE tenant_id=$1 AND agent_sub=$2 ORDER BY created_at DESC,id DESC LIMIT $3",
        [tenant, sub, incidentPageSize]);
      return journalReply({ incidents: recent.rows });
    }
    // Resolve ownership, the page boundary and the records in one snapshot.
    // The anchor must be in the same category as the requested rows.
    // A closed shift must never fall back to another shift's latest reports.
    const { rows } = await ctx.pool.query(`
      WITH mine AS NOT MATERIALIZED (
        SELECT id,category,summary,created_at FROM gs_incidents
        WHERE tenant_id=$1 AND agent_sub=$2 AND shift_id=$3
          AND ($6::text IS NULL OR category=$6)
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
      [tenant, sub, params.shiftId, params.after, incidentPageSize + 1, params.category ?? null]);
    if (!rows.length) return journalReply({ ...params, code: "INCIDENT_SHIFT_CHANGED" }, 409);
    if (!rows[0].valid_anchor) return journalReply({ ...params, code: "INCIDENT_PAGE_MISSING" }, 404);
    const incidents = rows[0].id === null ? [] : rows.slice(0, incidentPageSize)
      .map(({ id, category, summary, created_at }) => ({ id, category, summary, created_at: created_at.toISOString() }));
    const page = { ...params, incidents, next_after: rows.length > incidentPageSize ? incidents.at(-1).id : null };
    if (!validShiftJournal(page, params.shiftId, params.after ? [params.after] : [], params.category)) {
      return journalReply({ error: "Journal indisponible." }, 503);
    }
    return journalReply(page);
  } catch(e) { return apiError(e); }
}
export async function POST(request) {
  const ctx = await agentContext();
  if (ctx.error) return ctx.error;
  if (!validOrigin(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    const { message, status } = bodyFailure(error);
    // The request was rejected before any transaction. Its partial body
    // cannot safely supply a shift, attempt or other response field.
    if (status === 413) {
      return journalReply({ code: INCIDENT_SIZE_CODE, limit: DEFAULT_JSON_BYTES, error: message }, status);
    }
    return journalReply({ error: message }, status);
  }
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
      const error = "Le quart ne correspond plus. Vérifiez votre quart avant de signaler un incident.";
      return journalReply(incident.attemptId ? {
        code: "INCIDENT_SHIFT_CHANGED", error, shiftId: incident.shiftId, attemptId: incident.attemptId
      } : { error }, 409);
    }
    const shiftId = active.rows[0].id;
    // Only identified attempts opt into a bound receipt. Never echo the
    // narrative, category, agent or organization back to the form.
    const receipt = incident.attemptId ? { shiftId, attemptId: incident.attemptId } : {};
    const id = incident.attemptId ? incidentAttemptId(ctx.session, shiftId, incident.attemptId) : null;
    const values = [shiftId, ctx.session.tenant, ctx.session.sub, incident.category, incident.summary, id];
    const result = await client.query(`
      INSERT INTO gs_incidents (shift_id,tenant_id,agent_sub,category,summary,id)
      VALUES ($1,$2,$3,$4,$5,COALESCE($6::uuid,gen_random_uuid()))
      ON CONFLICT (id) DO NOTHING RETURNING id,created_at`, values);
    if (!result.rowCount) {
      // Only replay an exact match in the locked shift. A conflict must
      // never expose the stored text, overwrite it or create another audit.
      const existing = await client.query(`
        SELECT id,created_at FROM gs_incidents
        WHERE shift_id=$1 AND tenant_id=$2 AND agent_sub=$3
          AND category=$4 AND summary=$5 AND id=$6`, values);
      await client.query("ROLLBACK");
      if (!existing.rowCount) return journalReply({
        ...receipt, code: "INCIDENT_ATTEMPT_CONFLICT", error: "Tentative incompatible. Vérifiez le journal."
      }, 409);
      return journalReply({ ...receipt, ok: true, incident: existing.rows[0], replayed: true });
    }
    await client.query("INSERT INTO gs_audit (shift_id, tenant_id, actor_sub, action) VALUES ($1,$2,$3,'incident.create')", [active.rows[0].id, ctx.session.tenant, ctx.session.sub]);
    await client.query("COMMIT");
    return journalReply({ ...receipt, ok: true, incident: result.rows[0] }, 201);
  } catch(e) {
    try { await client.query("ROLLBACK"); } catch {}
    return apiError(e);
  } finally { client.release(); }
}
