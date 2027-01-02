import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const moduleUrl = source => "data:text/javascript," + encodeURIComponent(source);
let sequence = 0;

// Exercise the actual route and input validators without loading Nodemailer.
// Each route instance gets a separate in-memory outbox.
export async function loadPublicRoute(name) {
  assert.ok(["contact", "careers"].includes(name));
  const route = new URL("../../app/api/" + name + "/route.js", import.meta.url);
  const mailbox = new URL("../../lib/mailbox.mjs", import.meta.url);
  const outboxUrl = moduleUrl(`
    // Outbox ${++sequence}
    export { recipient } from ${JSON.stringify(mailbox.href)};
    export const calls = [];
    export const smtpConfig = () => ({ ok: true });
    export async function sendMail(payload) {
      calls.push(payload);
      return { ok: payload.replyTo !== "fail@example.invalid" };
    }
  `);
  const replacements = new Map([
    ["next/server", moduleUrl("export const NextResponse = Response;")],
    ["../../../lib/mailer.mjs", outboxUrl]
  ]);
  for (const file of ["read-json", name, "origin", "rate-limit"]) {
    const path = "../../../lib/" + file + ".mjs";
    replacements.set(path, new URL(path, route).href);
  }
  const source = (await readFile(route, "utf8")).replace(/from "([^"]+)"/g, (_, path) => {
    assert.ok(replacements.has(path), "Unexpected route dependency " + path);
    return "from " + JSON.stringify(replacements.get(path));
  });
  const { calls } = await import(outboxUrl);
  const { POST } = await import(moduleUrl(source));
  return { POST, calls };
}

export function withPublicEnv(t, env) {
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }
}
