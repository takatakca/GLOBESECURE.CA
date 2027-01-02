// Keep the opaque page tag out of URLs, request bodies and other portals.
// An old server that ignores the tag cannot authorize restoring a draft.
export function serviceViewFetch(view, request = fetch) {
  return async (url, options = {}) => {
    const method = options.method ?? "GET";
    if (typeof view !== "string" || !view || typeof url !== "string" ||
        !((/^\/api\/client\/requests(?:\?[^#]*)?$/.test(url) && ["GET", "POST"].includes(method)) ||
          (url === "/api/client/requests/receipt" && method === "GET"))) {
      throw new Error("Invalid client view");
    }
    const headers = new Headers(options.headers);
    headers.set("X-Service-View", view);
    const response = await request(url, {
      ...options, headers, mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error"
    });
    if (response.redirected || (response.status >= 200 && response.status < 300 &&
        response.headers.get("X-Service-View") !== view)) throw new Error("Unverified client view");
    return response;
  };
}
