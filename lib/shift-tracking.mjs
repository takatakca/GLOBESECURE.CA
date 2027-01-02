import { positionInput } from "./shifts.mjs";

const options = { enableHighAccuracy: true, maximumAge: 0 };
const unsupported = () => new Error("Géolocalisation non prise en charge.");

function locationError(error) {
  if (error?.code === 1) return new Error("Autorisation de localisation refusée.");
  if (error?.code === 3) return new Error("Délai de localisation dépassé.");
  return new Error("Position indisponible. Vérifiez les réglages de localisation.");
}

export const FIX_TIMEOUT = 12000;
export const POSITION_INTERVAL = 60000;

// Only compare ticks within this page. Neither a timezone change nor a
// correction to the device clock should allow an extra transmission.
const tick = () => performance.now();
export function positionTick(now = tick, previous = null) {
  let value;
  try { value = now(); } catch { /* Fail closed without disclosing device errors. */ }
  if (!Number.isFinite(value) || value < 0 || (previous !== null &&
      (!Number.isFinite(previous) || previous < 0 || value < previous))) {
    throw new Error("Horloge de suivi indisponible.");
  }
  return value;
}

// A lost START receipt leaves the shift ID unknown. Keep that attempt
// across manual verification without retaining the coordinates.
export function previousPositionTick(last, shiftId) {
  return last && (last.shiftId === null || last.shiftId === shiftId) ? last.at : null;
}

export function locateOnce(geolocation, signal, clock = globalThis, isVisible = () => true) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const now = () => clock.performance.now();
    function finish(error, point) {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clock.clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve(point);
    }
    function cancel() {
      finish(new DOMException("Localisation annulée.", "AbortError"));
    }
    function fail(error) {
      if (!settled) finish(locationError(error));
    }
    if (signal?.aborted) return cancel();
    if (!isVisible()) return finish(new Error("Onglet masqué, suivi suspendu."));
    if (typeof geolocation?.getCurrentPosition !== "function") return finish(unsupported());
    const start = positionTick(now);
    signal?.addEventListener("abort", cancel, { once: true });
    // The browser's own timeout can exclude the permission dialog.
    timer = clock.setTimeout(() => fail({ code: 3 }), FIX_TIMEOUT);
    try {
      geolocation.getCurrentPosition((value) => {
        if (settled) return;
        if (!isVisible()) return finish(new Error("Onglet masqué, suivi suspendu."));
        let current;
        try { current = positionTick(now, start); } catch (error) { return finish(error); }
        if (current - start >= FIX_TIMEOUT) return fail({ code: 3 });
        try {
          const point = positionInput(value?.coords);
          finish(point ? null : locationError(), point);
        } catch { fail(); }
      }, fail, { ...options, timeout: FIX_TIMEOUT });
    } catch (error) {
      fail(error);
    }
  });
}

export function observePosition({ geolocation, send, onFailure, now = tick, lastSentAt = null,
  isVisible = () => true }) {
  const controller = new AbortController();
  const { signal } = controller;
  let watchId;
  let sending = false;
  let sentAt = lastSentAt;
  let lastTick = lastSentAt;

  function clear() {
    if (watchId == null) return;
    const id = watchId;
    watchId = undefined;
    try {
      geolocation.clearWatch(id);
    } catch {
      // The abort signal still guards against late callbacks.
    }
  }
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    clear();
  }
  function fail(error) {
    if (signal.aborted) return;
    dispose();
    onFailure(error);
  }
  async function receive(value) {
    if (signal.aborted) return;
    if (!isVisible()) return fail(new Error("Onglet masqué, suivi suspendu."));
    if (sending) return;
    try { lastTick = positionTick(now, lastTick); } catch (error) { return fail(error); }
    if (sentAt !== null && lastTick - sentAt < POSITION_INTERVAL) return;
    const point = positionInput(value?.coords);
    if (!point) return fail(locationError());
    sending = true;
    sentAt = lastTick;
    try {
      await send(point, signal, sentAt);
    } catch (error) {
      fail(error instanceof Error ? error : new Error("Position non transmise."));
    } finally {
      sending = false;
    }
  }

  if (!isVisible()) {
    fail(new Error("Onglet masqué, suivi suspendu."));
    return dispose;
  }
  if (typeof geolocation?.watchPosition !== "function" || typeof geolocation?.clearWatch !== "function") {
    fail(unsupported());
    return dispose;
  }
  try {
    watchId = geolocation.watchPosition(receive, (error) => {
      if (!signal.aborted) fail(locationError(error));
    }, { ...options, timeout: 20000 });
    // A synchronous error can precede delivery of the watch ID.
    if (signal.aborted) clear();
  } catch (error) {
    fail(locationError(error));
  }
  return dispose;
}
