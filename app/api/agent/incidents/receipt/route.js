import { NextResponse } from "next/server";
import { agentContext } from "../../../../../lib/agent-access";
import { incidentAttemptId } from "../../../../../lib/incident-attempt.mjs";
import { receiptScope, validReceiptItem } from "../../../../../lib/incident-receipt.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request) {
  const ctx = await agentContext();
  if (ctx.error) {
    ctx.error.headers.set("Cache-Control", "private, no-store");
    return ctx.error;
  }
  const scope = receiptScope(request.headers);
  if (!scope || new URL(request.url).search) return reply({ error: "Références invalides." }, 400);
  try {
    const { tenant, sub } = ctx.session;
    const id = incidentAttemptId(ctx.session, scope.shiftId, scope.attemptId);
    // The active shift and the optional record must come from one snapshot.
    // Never search by equivalent text or return a different shift's record.
    const { rows } = await ctx.pool.query(`
      SELECT i.id, i.created_at, i.category, i.summary
      FROM gs_shifts s
      LEFT JOIN gs_incidents i ON i.shift_id=s.id AND i.tenant_id=s.tenant_id
        AND i.agent_sub=s.agent_sub AND i.id=$4
      WHERE s.tenant_id=$1 AND s.agent_sub=$2 AND s.id=$3 AND s.stopped_at IS NULL`,
      [tenant, sub, scope.shiftId, id]);
    if (!rows.length) return reply({ ...scope, code: "INCIDENT_SHIFT_CHANGED" }, 409);
    const row = rows[0];
    if (row.id === null) return reply({ ...scope, incident: null });
    const incident = {
      id: row.id, created_at: row.created_at.toISOString(), category: row.category, summary: row.summary
    };
    if (row.id !== id || !validReceiptItem(incident, true)) return reply({ error: "Reçu indisponible." }, 503);
    return reply({ ...scope, incident });
  } catch {
    return reply({ error: "Reçu indisponible." }, 503);
  }
}
