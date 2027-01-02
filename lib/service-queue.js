import { NextResponse } from "next/server";
import { hasRole } from "./roles.mjs";
import { parseServiceQueue } from "./client-requests.mjs";

function reply(body, status = 200, headers = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "X-Service-View", ...headers } });
}

export async function serviceQueueResponse(request, { session, pool, viewHeaders }, role) {
  const supervisor = role === "globesecure_supervisor";
  if ((!supervisor && role !== "globesecure_client") || !hasRole(session, role) ||
      !session?.tenant || !session.sub) {
    return reply({ error: "Accès refusé." }, 403);
  }
  const filter = parseServiceQueue(new URL(request.url).searchParams);
  if (!filter) return reply({ error: "Statut, service, date ou page invalide." }, 400);

  // The route fixes the view, even for sessions with both roles. Project
  // author identities only for supervisors. Internal notes are never selected.
  const limit = supervisor ? 200 : 100;
  const author = supervisor ? null : session.sub;
  // Use the tenant/request index only for entries in this page. A missing
  // historical transition is unknown, even if updated_at happens to match.
  const milestones = filter.timeline ? `
      LEFT JOIN LATERAL (
        SELECT min(e.created_at) FILTER (WHERE e.action='acknowledge') AS acknowledged_at,
               min(e.created_at) FILTER (WHERE e.action='close') AS closed_at
        FROM gs_client_request_events e
        WHERE e.tenant_id=$1 AND e.request_id=entry.id
      ) dates ON true` : "";
  const dates = filter.timeline ? `,
        CASE WHEN entry.status IN ('acknowledged','closed') THEN dates.acknowledged_at END AS acknowledged_at,
        CASE WHEN entry.status='closed' THEN dates.closed_at END AS closed_at` : "";
  try {
    // Apply exactly the same scope to the cursor and the page. Reading both
    // together handles a decision that moves a request out of the current queue.
    const result = await pool.query(`
      WITH visible AS NOT MATERIALIZED (
        SELECT id,${supervisor ? "author_sub," : ""}service,title,description,status,created_at,updated_at
        FROM gs_client_requests
        WHERE tenant_id=$1 AND ($2::text IS NULL OR author_sub=$2)
          AND ($3::text IS NULL OR status=$3)
          AND ($6::text IS NULL OR service=$6)
          -- Convert both local midnights separately. A day can span 23 or 25 hours.
          AND ($7::date IS NULL OR (
            created_at >= ($7::date::timestamp AT TIME ZONE 'America/Toronto')
            AND created_at < (($7::date + 1)::timestamp AT TIME ZONE 'America/Toronto')
          ))
      ), anchor AS (
        SELECT created_at,id FROM visible WHERE id=$4::uuid
        UNION ALL SELECT NULL::timestamptz,NULL::uuid WHERE $4::uuid IS NULL
      )
      SELECT entry.*${dates} FROM anchor
      LEFT JOIN LATERAL (
        SELECT v.* FROM visible v
        WHERE anchor.id IS NULL OR (v.created_at,v.id)<(anchor.created_at,anchor.id)
        ORDER BY v.created_at DESC,v.id DESC LIMIT $5
      ) entry ON true
      ${milestones}
      ORDER BY entry.created_at DESC,entry.id DESC`,
      [session.tenant, author, filter.status, filter.after, limit + 1, filter.service ?? null, filter.day ?? null]);

    if (!result.rowCount) return reply({ error: "Cette page n’est plus disponible. Revenez à la première page." }, 404);
    // A visible cursor at the end of the queue yields one empty join row.
    const requests = result.rows[0].id === null ? [] : result.rows.slice(0, limit);
    return reply({ requests, next_after: result.rowCount > limit ? requests.at(-1).id : null }, 200, viewHeaders);
  } catch {
    return reply({ error: "Demandes indisponibles." }, 503);
  }
}
