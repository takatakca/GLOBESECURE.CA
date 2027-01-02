import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// This tag only rejects a page that belongs to another client. It grants
// no access. The routes still check their current session and role first.
function identity(session) {
  return typeof session?.tenant === "string" && !!session.tenant &&
    typeof session.sub === "string" && !!session.sub;
}

function tag(session, nonce, secret) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["globesecure.service-view.v1", nonce, session.tenant, session.sub]))
    .digest("base64url");
}

export function createServiceView(session, secret = process.env.SESSION_SECRET) {
  if (!identity(session) || typeof secret !== "string" || secret.length < 32) return null;
  const nonce = randomBytes(24).toString("base64url");
  return nonce + "." + tag(session, nonce, secret);
}

export function acceptsServiceView(session, value, secret = process.env.SESSION_SECRET) {
  if (!identity(session)) return false;
  if (value === null) return true; // Existing API clients have no page tag.
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/.test(value) ||
      typeof secret !== "string" || secret.length < 32) return false;
  const [nonce, supplied] = value.split(".");
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(tag(session, nonce, secret)));
}

export function serviceViewHeaders(request) {
  const view = request.headers.get("X-Service-View");
  return view ? { "X-Service-View": view } : {};
}
