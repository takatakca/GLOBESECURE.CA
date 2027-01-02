// Model successful route headers even for invalid bodies and stalled reads.
// Tests that exercise missing headers construct the raw Response directly.
export function serviceJson(data, init = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private, no-store");
  return Response.json(data, { ...init, headers });
}
