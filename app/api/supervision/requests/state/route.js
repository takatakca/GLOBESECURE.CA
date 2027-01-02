import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { hasRole } from "../../../../../lib/roles.mjs";
import { requestId } from "../../../../../lib/client-requests.mjs";
import { acceptsSupervisorView, serviceViewHeaders } from "../../../../../lib/service-view.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200, headers = {}) {
  return NextResponse.json(body, {
    status, headers: { "Cache-Control": "private, no-store", Vary: "X-Service-Request, X-Service-View", ...headers }
  });
}

// A decision can move a row out of the filtered list. Read only the
// current state in the supervisor's own organization, without attribution.
export async function GET(request) {
  const session = await getSession();
  if (!hasRole(session, "globesecure_supervisor") || !acceptsSupervisorView(session, request.headers.get("X-Service-View"))) {
    return reply({ error: "Accès supervision refusé." }, 403);
  }
  const id = request.headers.get("X-Service-Request");
  if (!requestId(id) || new URL(request.url).search) return reply({ error: "Demande invalide." }, 400);
  const unavailable = () => reply({ error: "État indisponible." }, 503);
  const pool = database();
  if (!pool) return unavailable();
  try {
    const { rows } = await pool.query(
      "SELECT id,status,updated_at FROM gs_client_requests WHERE tenant_id=$1 AND id=$2",
      [session.tenant, id]);
    return reply({ request: rows[0] ?? null }, 200, serviceViewHeaders(request));
  } catch {
    return unavailable();
  }
}
