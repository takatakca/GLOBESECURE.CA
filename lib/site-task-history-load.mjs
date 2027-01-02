import { parseTaskHistory, validTaskHistory } from "./site-task-history.mjs";
import { requestSiteTasks } from "./site-task-transport.mjs";

// A history request owns just one cursor. Only a live reader may retire
// the surrounding task panel, even if a past request finishes much later.
export async function loadTaskHistory(query, signal, { onDenied, request, clock, agent, anchor }) {
  if (signal.aborted) return null;
  const params = new URLSearchParams({
    history: query.taskId, version: String(query.version), status: query.status, before: query.before
  });
  const expected = parseTaskHistory(params);
  if (!expected) return { error: true };
  const { kind, data } = await requestSiteTasks("/api/supervision/tasks?" + params, null, signal, request, clock);
  if (signal.aborted) return null;
  if (kind === "denied") {
    onDenied();
    return null;
  }
  if (kind === "conflict") return { stale: true };
  if (kind === "page" && validTaskHistory(data, expected, { agent, anchor })) return { page: data };
  return { error: true };
}
