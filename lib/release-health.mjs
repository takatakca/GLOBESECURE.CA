// One observation of the documented public health endpoint. No web
// credentials, provider access, redirects, retries or background work.
export const healthURL = "https://globesecure.ca/api/health";
const maxBytes = 8192;
export const maxSkewMs = 90_000;

export function validReleaseSha(value) {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);
}

async function readHealth(response) {
  const length = response.headers.get("content-length");
  if (!response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes))) {
    return null;
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = response.body.getReader();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) return null;
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function checkRelease(expected, { request, now = Date.now }) {
  const failure = { available: false, verified: false };
  if (!validReleaseSha(expected)) return { ...failure, reason: "invalid_expected_sha" };
  let response;
  const signal = AbortSignal.timeout(8000);
  try {
    response = await request(healthURL, {
      method: "GET", credentials: "omit", cache: "no-store", redirect: "manual",
      headers: { Accept: "application/json" }, signal
    });
    const http = { ...failure, status: response.status };
    if (response.redirected || (response.url && response.url !== healthURL) ||
        (response.status >= 300 && response.status < 400)) return { ...http, reason: "redirect" };
    if (response.status !== 200) return { ...http, reason: "http_status" };
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return { ...http, reason: "content_type" };
    const health = await readHealth(response);
    if (signal.aborted) return { ...http, reason: "timeout" };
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
    const observed = { ...http, available: true, expected, timestamp: stamp };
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
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
  }
}

export function exitStatus(result) {
  if (result.reason === "invalid_expected_sha") return 64;
  if (!result.available) return 1;
  return result.verified ? 0 : 2;
}
