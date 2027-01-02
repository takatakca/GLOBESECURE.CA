import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// This tag only rejects a page from another identity or portal. It grants
// no access. The routes still check their current session and role first.
function identity(session) {
  return typeof session?.tenant === "string" && !!session.tenant &&
    typeof session.sub === "string" && !!session.sub;
}

function tag(domain, session, nonce, secret) {
  return createHmac("sha256", secret)
    .update(JSON.stringify([domain, nonce, session.tenant, session.sub]))
    .digest("base64url");
}

function create(domain, session, secret = process.env.SESSION_SECRET) {
  if (!identity(session) || typeof secret !== "string" || secret.length < 32) return null;
  const nonce = randomBytes(24).toString("base64url");
  return nonce + "." + tag(domain, session, nonce, secret);
}

function accepts(domain, session, value, secret = process.env.SESSION_SECRET) {
  if (!identity(session)) return false;
  if (value === null) return true; // Existing API clients have no page tag.
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/.test(value) ||
      typeof secret !== "string" || secret.length < 32) return false;
  const [nonce, supplied] = value.split(".");
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(tag(domain, session, nonce, secret)));
}

// Never infer a portal from session.roles. One person can have both roles.
const client = "globesecure.service-view.v1";
const supervisor = "globesecure.supervisor-request-view.v1";
export const createServiceView = (session, secret) => create(client, session, secret);
export const acceptsServiceView = (session, value, secret) => accepts(client, session, value, secret);
export const createSupervisorView = (session, secret) => create(supervisor, session, secret);
export const acceptsSupervisorView = (session, value, secret) => accepts(supervisor, session, value, secret);

export function serviceViewHeaders(request) {
  const view = request.headers.get("X-Service-View");
  return view ? { "X-Service-View": view } : {};
}
