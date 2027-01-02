import { parseReleaseRecord } from "./release-record.mjs";

// One observation of the documented public health endpoint. No web
// credentials, provider access, redirects, retries or background work.
export const healthURL = "https://globesecure.ca/api/health";
const maxBytes = 8192;
export const maxSkewMs = 90_000;

export function validReleaseSha(value) {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);
}

// Discard transport data without letting a stalled or failed cleanup
// operation hold the observation open or replace a known HTTP result.
async function discard(source) {
  try { await source.cancel(); } catch { /* best effort */ }
}

async function readHealth(response, signal) {
  const length = response.headers.get("content-length");
  if (!response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes))) {
    return null;
  }
  // Fetch exposes decoded bytes. Only an unencoded body is comparable
  // with the declared wire length. Both remain subject to the byte limit.
  const encoding = response.headers.get("content-encoding")?.trim().toLowerCase();
  const declared = length !== null && (!encoding || encoding === "identity") ? Number(length) : null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = response.body.getReader();
  const interrupt = () => { void discard(reader); };
  signal.addEventListener("abort", interrupt, { once: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) return null;
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes || (declared !== null && size > declared)) return null;
      text += decoder.decode(value, { stream: true });
    }
    if (declared !== null && size !== declared) return null;
    return parseReleaseRecord(text + decoder.decode());
  } catch {
    return null;
  } finally {
    signal.removeEventListener("abort", interrupt);
    reader.releaseLock();
  }
}

const failure = { available: false, verified: false };
const timeout = () => ({ ...failure, reason: "timeout" });

async function observe(expected, request, now, signal) {
  let response;
  try {
    response = await request(healthURL, {
      method: "GET", credentials: "omit", cache: "no-store", redirect: "manual",
      headers: { Accept: "application/json" }, signal
    });
    if (signal.aborted) return timeout();
    const http = { ...failure, status: response.status };
    if (response.redirected || (response.url && response.url !== healthURL) ||
        (response.status >= 300 && response.status < 400)) return { ...http, reason: "redirect" };
    if (response.status !== 200) return { ...http, reason: "http_status" };
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return { ...http, reason: "content_type" };
    const health = await readHealth(response, signal);
    if (signal.aborted) return timeout();
    if (health?.ok !== true || health.service !== "globesecure-web") {
      return { ...http, reason: "invalid_health" };
    }
    const cache = response.headers.get("cache-control") || "";
    const age = response.headers.get("age");
    if (!cache.split(",").some(part => part.trim().toLowerCase() === "no-store") ||
        (age !== null && !/^0+$/.test(age))) return { ...http, reason: "cache_unverified" };
    const stamp = health.timestamp;
    const time = typeof stamp === "string" ? Date.parse(stamp) : NaN;
    const current = now();
    if (!Number.isFinite(time) || new Date(time).toISOString() !== stamp ||
        !Number.isFinite(current) || Math.abs(time - current) > maxSkewMs) {
      return { ...http, reason: "time_unverified" };
    }
    // The same instant must determine both freshness and the saved UTC slot.
    const observed = { ...http, available: true, expected, timestamp: stamp, checkedAt: new Date(current).toISOString() };
    if (!validReleaseSha(health.release)) return { ...observed, reason: "missing_release" };
    const verified = health.release === expected;
    return {
      ...observed, verified, release: health.release,
      reason: verified ? "match" : "release_mismatch"
    };
  } catch {
    // Do not echo raw exceptions, response headers or untrusted body fields.
    return { ...failure, reason: signal.aborted ? "timeout" : "request_failed" };
  } finally {
    if (response?.body && !response.body.locked) void discard(response.body);
  }
}

export async function checkRelease(expected, { request, now = Date.now, clock = globalThis }) {
  if (!validReleaseSha(expected)) return { ...failure, reason: "invalid_expected_sha" };
  const controller = new AbortController();
  let timer;
  // A transport may ignore the abort signal. Settle the caller independently
  // and never let a late response trigger parsing or another request.
  const deadline = new Promise(resolve => {
    timer = clock.setTimeout(() => {
      resolve(timeout());
      controller.abort();
    }, 8000);
  });
  try {
    return await Promise.race([observe(expected, request, now, controller.signal), deadline]);
  } finally {
    clock.clearTimeout(timer);
  }
}

export function exitStatus(result) {
  if (result.reason === "invalid_expected_sha") return 64;
  if (!result.available) return 1;
  return result.verified ? 0 : 2;
}
