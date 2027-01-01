import { CONSENT_VERSION } from "./shifts.mjs";

// A read can restore the checkbox, never a running geolocation watch.
export function readShiftStatus(data) {
  const active = data?.active;
  if (typeof data?.consentVersion !== "string" || (active !== null && (
    typeof active?.id !== "string" || !active.id ||
    !Number.isFinite(Date.parse(active.started_at)) ||
    typeof active.consent_active !== "boolean"
  ))) throw new Error("État du quart incomplet.");
  return { active, currentVersion: data.consentVersion === CONSENT_VERSION };
}

export function canResume(status, expectedId) {
  return !!expectedId && status?.currentVersion === true &&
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
  return { begin, finish, cancel };
}
