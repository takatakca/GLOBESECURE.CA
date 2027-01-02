// Only a deliberate click starts this operation. Losing the response
// cannot tell us whether the server refreshed the roster entry.
export async function submitEnrollment({ signal, request = fetch, clock = globalThis } = {}) {
  if (signal?.aborted) return "unknown";
  const owner = new AbortController();
  let cancel;
  const interrupted = new Promise(resolve => {
    cancel = () => {
      resolve("unknown");
      owner.abort();
    };
  });
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = clock.setTimeout(cancel, 15000);
  async function send() {
    const response = await request("/api/agent/roster", {
      method: "POST", signal: owner.signal, credentials: "same-origin",
      mode: "same-origin", cache: "no-store", redirect: "error",
    });
    if (owner.signal.aborted || response.redirected) return "unknown";
    if (response.status === 401 || response.status === 403) return "denied";
    if (response.status !== 200 || response.headers.has("content-range") ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return "unknown";
    }
    const data = await response.json();
    return data?.ok === true && Object.hasOwn(data, "ok") && Object.keys(data).length === 1 &&
      !Array.isArray(data) ? "confirmed" : "unknown";
  }
  try {
    const result = await Promise.race([send(), interrupted]);
    return owner.signal.aborted ? "unknown" : result;
  } catch {
    return "unknown";
  } finally {
    clock.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
