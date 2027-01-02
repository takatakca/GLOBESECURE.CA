// Keep the opaque page tag out of URLs, request bodies and other portals.
// An old server that ignores the tag cannot authorize restoring a draft.
export function serviceViewFetch(view, request = fetch) {
  return scopedFetch(view, request, "/api/client/requests", "POST", "/receipt");
}

export function supervisorViewFetch(view, request = fetch) {
  return scopedFetch(view, request, "/api/supervision/requests", "PATCH", "/state");
}

function scopedFetch(view, request, base, write, lookup) {
  return async (url, options = {}) => {
    const method = options.method ?? "GET";
    const read = method === "GET" && typeof url === "string" &&
      (url === base || url === base + lookup || (url.startsWith(base + "?") && !url.includes("#")));
    if (typeof view !== "string" || !view || (!read && !(url === base && method === write))) {
      throw new Error("Invalid request view");
    }
    const headers = new Headers(options.headers);
    headers.set("X-Service-View", view);
    const response = await request(url, {
      ...options, headers, mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error"
    });
    if (response.redirected || (response.status >= 200 && response.status < 300 &&
        response.headers.get("X-Service-View") !== view)) throw new Error("Unverified request view");
    return response;
  };
}
