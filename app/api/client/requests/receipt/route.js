import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { hasRole } from "../../../../../lib/roles.mjs";
import { requestAttempt } from "../../../../../lib/client-requests.mjs";
import { serviceRequestId } from "../../../../../lib/service-request-id.mjs";
import { acceptsServiceView, serviceViewHeaders } from "../../../../../lib/service-view.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200, headers = {}) {
  return NextResponse.json(body, {
    status, headers: { "Cache-Control": "private, no-store", Vary: "X-Request-Attempt, X-Service-View", ...headers },
  });
}

// Same scope as the client's own request list. A miss is a snapshot, not
// permission to create a request. No submission, quota or audit writes.
export async function GET(request) {
  const session = await getSession();
  if (!hasRole(session, "globesecure_client") || !acceptsServiceView(session, request.headers.get("X-Service-View"))) {
    return reply({ error: "Accès client refusé." }, 403);
  }
  const attemptId = requestAttempt(request.headers.get("X-Request-Attempt"));
  if (!attemptId || new URL(request.url).search) return reply({ error: "Tentative invalide." }, 400);
  const unavailable = () => reply({ error: "Consultation du reçu indisponible." }, 503);
  const pool = database();
  if (!pool) return unavailable();
  try {
    const id = serviceRequestId(session, attemptId);
    const { rows } = await pool.query(`
      SELECT id,service,title,description,status,created_at,updated_at
      FROM gs_client_requests
      WHERE tenant_id=$1 AND author_sub=$2 AND id=$3`, [session.tenant, session.sub, id]);
    return reply({ attemptId, request: rows[0] ?? null }, 200, serviceViewHeaders(request));
  } catch {
    return unavailable();
  }
}
