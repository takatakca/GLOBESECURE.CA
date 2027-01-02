import { NextResponse } from "next/server";
import { getSession, hasRole } from "./auth";
import { database } from "./db";
import { requestIsSameSite } from "./origin.mjs";
import { bodyFailure } from "./read-json.mjs";
import { readServiceCommand } from "./service-command.mjs";
import { parseSiteTask } from "./site-tasks.mjs";
import { parseSiteTaskPages } from "./site-task-pages.mjs";
import { parseTaskHistory } from "./site-task-history.mjs";
import { validSiteTaskRows } from "./site-task-snapshot.mjs";
import { readSiteTaskPage, olderTaskEvents, saveSiteTask, TaskError } from "./site-task-store.mjs";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function handleSiteTasks(request, role) {
  if (process.env.GLOBESECURE_SITE_TASKS_ENABLED !== "true") {
    return reply({ error: "Fonction indisponible." }, 404);
  }
  const session = await getSession();
  if (!session?.tenant || !session.sub || !hasRole(session, role)) {
    return reply({ error: "Accès refusé." }, 403);
  }
  const params = new URL(request.url).searchParams;
  const supervisor = role === "globesecure_supervisor";
  const history = supervisor && request.method === "GET" && params.has("history") && parseTaskHistory(params);
  const pages = !history && parseSiteTaskPages(params, supervisor);
  if ((!pages && !history) || (request.method === "POST" && params.size)) return reply({ error: "Page de liste invalide." }, 400);
  let input;
  if (request.method === "POST") {
    if (!requestIsSameSite(request)) return reply({ error: "Origine invalide." }, 403);
    try {
      input = parseSiteTask(await readServiceCommand(request), role);
    } catch (error) {
      const failure = bodyFailure(error);
      return reply({ error: failure.message }, failure.status);
    }
    if (!input) return reply({ error: "Vérifiez la tâche, sa version et son échéance." }, 400);
  }
  try {
    const pool = database();
    if (!pool) return reply({ error: "Base non configurée." }, 503);
    if (history) return reply(await olderTaskEvents(pool, session, role, history));
    if (!input) {
      const { data, visibleUntil } = await readSiteTaskPage(pool, session, role, pages);
      const readAt = new Date();
      if (!validSiteTaskRows(data, supervisor, pages.tasks.filter, pages.tasks.scope) ||
          (supervisor && (data.tasks.length || data.assignments.length) && !(Date.parse(visibleUntil) > readAt.getTime()))) {
        return reply({ error: "Liste temporairement indisponible." }, 503);
      }
      const response = reply(data);
      response.headers.set("X-Task-Read-At", readAt.toISOString());
      if (visibleUntil) response.headers.set("X-Task-Visible-Until", visibleUntil);
      return response;
    }
    const task = await saveSiteTask(pool, session, role, input);
    return reply({ task }, input.action === "create" ? 201 : 200);
  } catch (error) {
    if (error instanceof TaskError) return reply({ error: error.message }, error.status);
    return reply({ error: "Tâches temporairement indisponibles." }, 503);
  }
}
