import { validIncident, validIncidentReference } from "./incidents.mjs";

const exact = (value, keys) => !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const nonBlank = value => typeof value === "string" && !!value.trim();

function outcome(status, data, sent) {
  if (status === 400 && exact(data, ["error"]) && nonBlank(data.error)) return "invalid";
  if (data?.shiftId !== sent.shiftId || data?.attemptId !== sent.attemptId) return "unknown";
  if (status === 409) {
    if (!exact(data, ["shiftId", "attemptId", "code", "error"]) || !nonBlank(data.error)) return "unknown";
    if (data.code === "INCIDENT_ATTEMPT_CONFLICT") return "conflict";
    return data.code === "INCIDENT_SHIFT_CHANGED" ? "shift" : "unknown";
  }
  const keys = ["ok", "shiftId", "attemptId", "incident"];
  if (status === 200) keys.push("replayed");
  if (!exact(data, keys) || data.ok !== true || (status === 200 && data.replayed !== true)) return "unknown";
  if (!exact(data.incident, ["id", "created_at"])) return "unknown";
  const { id, created_at } = data.incident;
  // Identified incidents use the server's name-based UUIDv8.
  if (!validIncidentReference(id) || id[14] !== "8" || typeof created_at !== "string" ||
      created_at.length !== 24 || created_at.startsWith("0000")) return "unknown";
  const time = Date.parse(created_at);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== created_at) return "unknown";
  return status === 200 ? "replayed" : "created";
}

// A timed-out write can still commit. Always leave a manual retry tied to
// the original attempt, even if the transport ignores an abort during JSON.
export async function submitIncident(body, { signal, request = fetch, clock = globalThis } = {}) {
  const keys = ["shiftId", "attemptId", "category", "summary"];
  const sent = validIncident(body);
  if (signal?.aborted || !sent?.attemptId || !exact(body, keys) ||
      keys.some(key => sent[key] !== body[key])) return "unknown";
  const controller = new AbortController();
  let settle;
  const interrupted = new Promise(resolve => { settle = resolve; });
  function cancel() {
    settle("unknown");
    controller.abort();
  }
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = clock.setTimeout(cancel, 15000);
  async function transfer() {
    const response = await request("/api/agent/incidents", {
      method: "POST", signal: controller.signal, credentials: "same-origin", mode: "same-origin",
      redirect: "error", cache: "no-store", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sent)
    });
    if (controller.signal.aborted || response.redirected || ![200, 201, 400, 409].includes(response.status) ||
        response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return "unknown";
    return outcome(response.status, await response.json(), sent);
  }
  try {
    const result = await Promise.race([transfer(), interrupted]);
    return controller.signal.aborted ? "unknown" : result;
  } catch {
    return "unknown";
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
