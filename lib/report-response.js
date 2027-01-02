import { NextResponse } from "next/server";
import { getSession, hasRole } from "./auth";
import { database } from "./db";
import { parseReportArchive, readReportArchive } from "./report-archive.mjs";
import { reportFilterMode } from "./report-period.mjs";
import { isArchiveId } from "./report-page.mjs";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function clientTenant() {
  const session = await getSession();
  return session?.sub && hasRole(session, "globesecure_client") ? session.tenant : null;
}

export async function serveReportList(request, { indexOnly }) {
  const tenant = await clientTenant();
  if (!tenant) return reply({ error: "Accès client refusé." }, 403);
  const parameters = parseReportArchive(new URL(request.url).searchParams, request.headers.get("X-Report-Title"),
    request.headers.get("X-Report-From"), request.headers.get("X-Report-To"));
  if (!parameters) return reply({ error: "Vérifiez le titre, les dates de publication et la page demandée." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Service de rapports non configuré." }, 503);
  try {
    const page = await readReportArchive(pool, tenant, parameters, { indexOnly });
    if (!page) return reply({ error: "Page introuvable. Revenez à la première page." }, 404);
    const response = reply(page);
    response.headers.set("X-Report-Filters", reportFilterMode(parameters.title, parameters.from));
    return response;
  } catch {
    return reply({ error: "Rapports temporairement indisponibles." }, 503);
  }
}

export async function serveReportDocument(request) {
  const tenant = await clientTenant();
  if (!tenant) return reply({ error: "Accès client refusé." }, 403);
  const id = request.headers.get("X-Report-Id");
  if (!isArchiveId(id) || new URL(request.url).search) return reply({ error: "Rapport invalide." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Service de rapports non configuré." }, 503);
  try {
    const { rows } = await pool.query(
      "SELECT id,title,body,published_at FROM gs_client_reports WHERE tenant_id=$1 AND id=$2", [tenant, id]);
    if (!rows.length) return reply({ error: "Rapport introuvable." }, 404);
    const response = reply({ report: rows[0] });
    response.headers.set("Vary", "X-Report-Id");
    return response;
  } catch {
    return reply({ error: "Rapport temporairement indisponible." }, 503);
  }
}
