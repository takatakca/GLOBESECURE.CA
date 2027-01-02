import { CONSENT_VERSION } from "./shifts.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const shiftIdValid = id => typeof id === "string" && uuid.test(id);
export const hasFields = (value, fields) => !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));

export function shiftTime(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

// A read can restore the checkbox, never a running geolocation watch.
export function readShiftStatus(data) {
  const active = data?.active;
  if (!hasFields(data, ["active", "consentVersion"]) || typeof data.consentVersion !== "string" ||
    !data.consentVersion.trim() || (active !== null && (
    !hasFields(active, ["id", "started_at", "consent_active"]) ||
    !shiftIdValid(active.id) || !shiftTime(active.started_at) ||
    typeof active.consent_active !== "boolean"
  ))) throw new Error("État du quart incomplet.");
  return { active, currentVersion: data.consentVersion === CONSENT_VERSION };
}

export function canResume(status, expectedId) {
  return shiftIdValid(expectedId) && status?.currentVersion === true &&
    status.active?.id === expectedId && status.active.consent_active === true;
}

// Serialize clicks before React renders disabled controls. STOP preempts
// a slow read or consent update. Only the current action can update the UI.
export function shiftActions() {
  let pending = null;
  function cancel() {
    pending?.controller.abort();
    pending = null;
  }
  function suspend() {
    // Do not interrupt a requested withdrawal or STOP on a tab change.
    // Neither action can start location tracking on completion.
    if (pending?.kind === "stop" || pending?.kind === "revoke") return pending.kind;
    cancel();
    return null;
  }
  function begin(kind) {
    if (pending && (kind !== "stop" || pending.kind === "stop")) return null;
    cancel();
    const controller = new AbortController();
    pending = { kind, controller };
    return controller.signal;
  }
  function finish(signal) {
    if (pending?.controller.signal !== signal) return false;
    pending = null;
    return true;
  }
  return { begin, finish, cancel, suspend };
}
