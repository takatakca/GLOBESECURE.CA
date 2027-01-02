// Service portal transport helpers shared by list reads and receipts.
import { privateJsonHeaders } from "./private-json.mjs";

export function exact(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function instant(value) {
  return typeof value === "string" && value.length === 24 && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

// A missing historical event is unknown, never an inferred transition.
// Both endpoints are required. Canonical UTC instants sort lexically and
// distinct PostgreSQL events can share a serialized millisecond.
export function serviceChronology(created, updated, ...events) {
  if (!instant(created) || !instant(updated)) return false;
  let previous = created;
  for (const event of events) {
    if (event === null) continue;
    if (!instant(event) || event < previous) return false;
    previous = event;
  }
  return previous <= updated;
}

// A range may itself be parseable JSON. A partial refusal is also
// inconclusive and must never retire the key of an in-flight POST.
export function wholeResponse(response) {
  return !response.redirected && response.status !== 206 && !response.headers.has("content-range");
}

export function jsonResponse(response) {
  // Refusals never decode a body. Only a complete, non-cacheable JSON
  // response may restore a list, confirm a write or resolve an attempt.
  return wholeResponse(response) && privateJsonHeaders(response.headers);
}

// Bound both fetch and decoding. An interrupted operation cannot commit UI
// state or clear a pending attempt from inside a late transport callback.
export async function withServiceDeadline(operation, ms, { signal, clock = globalThis }, expired = null) {
  if (signal?.aborted) return null;
  const controller = new AbortController();
  let timer, cancel;
  const interrupted = new Promise(resolve => {
    cancel = () => { resolve(null); controller.abort(); };
    signal?.addEventListener("abort", cancel, { once: true });
    timer = clock.setTimeout(() => {
      resolve(expired);
      controller.abort();
    }, ms);
  });
  try {
    const result = await Promise.race([operation(controller.signal), interrupted]);
    return signal?.aborted ? null : result;
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
