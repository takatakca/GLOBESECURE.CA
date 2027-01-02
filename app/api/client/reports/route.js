import { NextResponse } from "next/server";
import { getSession, hasRole } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { parseReportArchive, readReportArchive } from "../../../../lib/report-archive.mjs";
import { reportFilterMode } from "../../../../lib/report-period.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request) {
  const session = await getSession();
  if (!session?.tenant || !session.sub || !hasRole(session, "globesecure_client")) {
    return reply({ error: "Accès client refusé." }, 403);
  }
  const parameters = parseReportArchive(new URL(request.url).searchParams, request.headers.get("X-Report-Title"),
    request.headers.get("X-Report-From"), request.headers.get("X-Report-To"));
  if (!parameters) return reply({ error: "Vérifiez le titre, les dates de publication et la page demandée." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Service de rapports non configuré." }, 503);
  try {
    const page = await readReportArchive(pool, session.tenant, parameters);
    if (!page) return reply({ error: "Page introuvable. Revenez à la première page." }, 404);
    const response = reply(page);
    response.headers.set("X-Report-Filters", reportFilterMode(parameters.title, parameters.from));
    return response;
  } catch {
    return reply({ error: "Rapports temporairement indisponibles." }, 503);
  }
}
