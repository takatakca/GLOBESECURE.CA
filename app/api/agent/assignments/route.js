import { NextResponse } from "next/server";
import { getSession, hasRole } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { agentAssignmentPage, parseAssignmentPage } from "../../../../lib/agent-assignment-page.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request) {
  const session = await getSession();
  if (!session?.tenant || !session.sub || !hasRole(session, "globesecure_agent")) {
    return reply({ error: "Accès agent refusé." }, 403);
  }
  const query = parseAssignmentPage(new URL(request.url).searchParams);
  if (!query) return reply({ error: "Page d’affectations invalide." }, 400);
  const pool = database();
  if (!pool) return reply({ error: "Base de données non configurée." }, 503);
  try {
    const page = await agentAssignmentPage(pool, session.tenant, session.sub, query.after, query.updates, query.day);
    if (!page) return reply({ error: "Cette page n’est plus disponible. Revenez à la première page." }, 404);
    return reply(page);
  } catch {
    return reply({ error: "Affectations temporairement indisponibles." }, 503);
  }
}
