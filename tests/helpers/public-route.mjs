import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const moduleUrl = source => "data:text/javascript," + encodeURIComponent(source);
let sequence = 0;

// Exercise the actual route and input validators without loading Nodemailer.
// Each route instance gets a separate in-memory outbox.
export async function loadPublicRoute(name) {
  assert.ok(["contact", "careers"].includes(name));
  const route = new URL("../../app/api/" + name + "/route.js", import.meta.url);
  const outboxUrl = moduleUrl(`
    // Outbox ${++sequence}
    export const calls = [];
    export async function sendMail(payload) {
      calls.push(payload);
      return { ok: payload.replyTo !== "fail@example.invalid" };
    }
  `);
  const replacements = new Map([
    ["../../../lib/mailer.mjs", outboxUrl]
  ]);
  for (const file of ["read-json", name, "origin", "rate-limit", "intake-config", "intake-reply"]) {
    const path = "../../../lib/" + file + ".mjs";
    replacements.set(path, new URL(path, route).href);
  }
  const source = (await readFile(route, "utf8")).replace(/from "([^"]+)"/g, (_, path) => {
    assert.ok(replacements.has(path), "Unexpected route dependency " + path);
    return "from " + JSON.stringify(replacements.get(path));
  });
  const { calls } = await import(outboxUrl);
  const { POST: handle } = await import(moduleUrl(source));
  async function POST(request) {
    const response = await handle(request);
    assert.equal(response.headers.get("cache-control"), "private, no-store", name + " " + response.status);
    assert.equal(response.headers.has("retry-after"), response.status === 429);
    return response;
  }
  return { POST, calls };
}

export function withPublicEnv(t, env) {
  // Validate an isolated configuration with the real page/route policy.
  // The only delivery implementation in this fixture is the array above.
  const configuration = {
    SMTP_HOST: "relay.example.invalid", SMTP_PORT: "587", SMTP_TLS_MODE: "starttls",
    SMTP_USER: "", SMTP_PASSWORD: "", CONTACT_FROM_EMAIL: "notice@example.invalid",
    CONTACT_TO_EMAIL: "", CAREERS_TO_EMAIL: "", PRIVACY_POLICY_APPROVED: "false",
    ...env
  };
  for (const [key, value] of Object.entries(configuration)) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }
}
