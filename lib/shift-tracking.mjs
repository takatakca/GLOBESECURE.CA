import { positionInput } from "./shifts.mjs";

const options = { enableHighAccuracy: true, maximumAge: 0 };
const unsupported = () => new Error("Géolocalisation non prise en charge.");

function locationError(error) {
  if (error?.code === 1) return new Error("Autorisation de localisation refusée.");
  if (error?.code === 3) return new Error("Délai de localisation dépassé.");
  return new Error("Position indisponible. Vérifiez les réglages de localisation.");
}

export function locateOnce(geolocation, signal) {
  return new Promise((resolve, reject) => {
    let settled = false;
    function finish(error, point) {
      if (settled) return;
      settled = true;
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
    if (typeof geolocation?.getCurrentPosition !== "function") return finish(unsupported());
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      geolocation.getCurrentPosition((value) => {
        if (settled) return;
        const point = positionInput(value?.coords);
        finish(point ? null : locationError(), point);
      }, fail, { ...options, timeout: 12000 });
    } catch (error) {
      fail(error);
    }
  });
}

export function observePosition({ geolocation, send, onFailure, now = Date.now, lastSentAt = null }) {
  const controller = new AbortController();
  const { signal } = controller;
  let watchId;
  let sending = false;
  let sentAt = lastSentAt;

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
    if (signal.aborted || sending) return;
    const time = now();
    if (sentAt !== null && time - sentAt < 60000) return;
    const point = positionInput(value?.coords);
    if (!point) return fail(locationError());
    sending = true;
    sentAt = time;
    try {
      await send(point, signal);
    } catch (error) {
      fail(error instanceof Error ? error : new Error("Position non transmise."));
    } finally {
      sending = false;
    }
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
