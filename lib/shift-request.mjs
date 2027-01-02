import { CONSENT_VERSION, positionInput, startInput } from "./shifts.mjs";
import { hasFields, readShiftStatus, shiftIdValid, shiftTime } from "./shift-controls.mjs";

const denied = Symbol("agent access denied");

export class AgentAccessError extends Error {
  constructor() { super("Accès agent refusé. Vérifiez votre quart."); }
}

const validPoint = point => hasFields(point, ["latitude", "longitude", "accuracy"]) && !!positionInput(point);
function validRequest(route, body) {
  if (route === "shifts") {
    if (body === undefined) return true;
    if (body?.action === "start") return hasFields(body, ["action", "position", "consent", "consentVersion"]) &&
      startInput(body) && validPoint(body.position);
    // The explicit recovery button can stop an unconfirmed START without
    // a shift ID or location. Never silently drop an invalid reference.
    return body?.action === "stop" && (hasFields(body, ["action"]) ||
      (hasFields(body, ["action", "shiftId"]) && shiftIdValid(body.shiftId)));
  }
  if (!shiftIdValid(body?.shiftId)) return false;
  if (route === "position") return hasFields(body, ["position", "shiftId"]) && validPoint(body.position);
  if (route !== "consent") return false;
  if (body.action === "revoke") return hasFields(body, ["action", "shiftId"]);
  return body.action === "grant" && body.consent === true && body.consentVersion === CONSENT_VERSION &&
    hasFields(body, ["action", "shiftId", "consent", "consentVersion"]);
}

function confirmed(route, sent, data) {
  if (!sent) {
    readShiftStatus(data);
    return true;
  }
  if (data?.ok !== true) return false;
  if (route !== "shifts") return hasFields(data, ["ok"]);
  if (!hasFields(data, ["ok", "shift"])) return false;
  const { shift } = data;
  if (!shiftIdValid(shift?.id) || !shiftTime(shift.started_at)) return false;
  if (sent.action === "start") return hasFields(shift, ["id", "started_at"]);
  return hasFields(shift, ["id", "started_at", "stopped_at"]) &&
    (!sent.shiftId || sent.shiftId === shift.id) && shiftTime(shift.stopped_at) &&
    shift.stopped_at >= shift.started_at;
}

// STOP preempts other actions. Neither a late fetch nor a hanging JSON
// decoder may keep the controls busy once the owner cancels or time runs out.
export async function shiftRequest(route, signal, body, { request = fetch, clock = globalThis } = {}) {
  const failure = "Opération non confirmée. Vérifiez votre quart.";
  if (signal?.aborted || !validRequest(route, body)) throw new Error(failure);
  const sent = body && { ...body };
  const controller = new AbortController();
  let interrupt;
  const stopped = new Promise(resolve => { interrupt = resolve; });
  function cancel() {
    interrupt(null);
    controller.abort();
  }
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = clock.setTimeout(cancel, 15000);
  async function transfer() {
    const response = await request("/api/agent/" + route, {
      mode: "same-origin", credentials: "same-origin", redirect: "error",
      cache: "no-store", signal: controller.signal,
      ...(sent ? { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sent) } : { method: "GET" })
    });
    if (controller.signal.aborted || response.redirected) return null;
    if (response.status === 401 || response.status === 403) return denied;
    if (response.status !== 200 ||
        response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
    const data = await response.json();
    return confirmed(route, sent, data) ? data : null;
  }
  let result;
  try {
    result = await Promise.race([transfer(), stopped]);
  } catch {
    // Server, network and parser messages may contain private content.
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
  if (result && !controller.signal.aborted) {
    if (result === denied) throw new AgentAccessError();
    return result;
  }
  throw new Error(controller.signal.aborted && !signal?.aborted ? "Délai de réponse dépassé. Vérifiez votre quart." : failure);
}
