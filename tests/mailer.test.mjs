import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { smtpConfig, recipient, sendMail, intakeReady } from "../lib/mailer.mjs";
import nextConfig from "../next.config.mjs";

const base = { SMTP_HOST: "smtp.example.ca", SMTP_PORT: "587", CONTACT_FROM_EMAIL: "noreply@globesecure.ca", SMTP_USER: "u", SMTP_PASSWORD: "p" };

test("SMTP config is closed by default", () => {
  const result = smtpConfig({});
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes("SMTP_HOST"));
});
test("STARTTLS is required by default with TLS 1.2+", () => {
  const result = smtpConfig(base);
  assert.equal(result.ok, true);
  assert.equal(result.transport.requireTLS, true);
  assert.equal(result.transport.secure, false);
  assert.equal(result.transport.tls.minVersion, "TLSv1.2");
});
test("implicit TLS mode uses secure transport", () => assert.equal(smtpConfig({ ...base, SMTP_PORT: "465", SMTP_TLS_MODE: "implicit" }).transport.secure, true));
test("plaintext SMTP is refused for a remote relay", () => assert.equal(smtpConfig({ ...base, SMTP_TLS_MODE: "none" }).ok, false));
test("user without password is refused", () => assert.equal(smtpConfig({ ...base, SMTP_PASSWORD: "" }).ok, false));
test("Resend key alone never enables intake", () => assert.equal(intakeReady("CONTACT_TO_EMAIL", { RESEND_API_KEY: "x", CONTACT_TO_EMAIL: "a@b.ca", CONTACT_FROM_EMAIL: "c@d.ca", PRIVACY_POLICY_APPROVED: "true" }), false));
test("intake needs privacy approval, SMTP and a destination", () => {
  const env = { ...base, CONTACT_TO_EMAIL: "bureau@globesecure.ca", PRIVACY_POLICY_APPROVED: "true" };
  assert.equal(intakeReady("CONTACT_TO_EMAIL", env), true);
  assert.equal(intakeReady("CONTACT_TO_EMAIL", { ...env, PRIVACY_POLICY_APPROVED: "false" }), false);
  assert.equal(intakeReady("CAREERS_TO_EMAIL", env), false);
});
test("recipient rejects header injection and lists", () => {
  assert.equal(recipient("a@b.ca\r\nBcc: x@y.ca"), "");
  assert.equal(recipient("a@b.ca, c@d.ca"), "");
  assert.equal(recipient(" a@b.ca "), "a@b.ca");
});
test("camera is allowed for the site itself (QR patrol scanner)", async () => {
  const rules = await nextConfig.headers();
  const policy = rules[0].headers.find((h) => h.key === "Permissions-Policy").value;
  assert.match(policy, /camera=\(self\)/);
  assert.match(policy, /microphone=\(\)/);
});

function fakeSmtp({ rejectRcpt = false } = {}) {
  const received = { rcpt: [], data: "" };
  const server = net.createServer((socket) => {
    let inData = false; let buffer = "";
    socket.write("220 test ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let index;
      while ((index = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 2);
        if (inData) {
          if (line === ".") { inData = false; socket.write("250 2.0.0 queued as T1\r\n"); } else received.data += line + "\n";
          continue;
        }
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === "EHLO" || verb === "HELO") socket.write("250-test\r\n250 8BITMIME\r\n");
        else if (verb === "MAIL") socket.write("250 OK\r\n");
        else if (verb === "RCPT") { received.rcpt.push(line); socket.write(rejectRcpt ? "550 no such user\r\n" : "250 OK\r\n"); }
        else if (verb === "DATA") { inData = true; socket.write("354 go\r\n"); }
        else if (verb === "QUIT") { socket.end("221 bye\r\n"); }
        else socket.write("250 OK\r\n");
      }
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, received, port: server.address().port })));
}

test("delivers through a real SMTP exchange (local loopback relay)", async () => {
  const { server, received, port } = await fakeSmtp();
  try {
    const env = { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_TLS_MODE: "none", CONTACT_FROM_EMAIL: "noreply@globesecure.ca" };
    const result = await sendMail({ to: "bureau@globesecure.ca", subject: "Test\r\nBcc: evil@x.ca", text: "Bonjour", replyTo: "client@example.ca" }, env);
    assert.equal(result.ok, true);
    assert.match(received.rcpt[0], /bureau@globesecure\.ca/);
    assert.equal(received.rcpt.length, 1);
    assert.match(received.data, /Subject: Test Bcc: evil@x\.ca/);
    assert.match(received.data, /Reply-To: client@example\.ca/);
  } finally { server.close(); }
});
test("a relay rejection is reported as failure, never as sent", async () => {
  const { server, port } = await fakeSmtp({ rejectRcpt: true });
  try {
    const env = { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_TLS_MODE: "none", CONTACT_FROM_EMAIL: "noreply@globesecure.ca" };
    const result = await sendMail({ to: "bureau@globesecure.ca", subject: "x", text: "y" }, env);
    assert.equal(result.ok, false);
  } finally { server.close(); }
});
test("unreachable relay fails closed", async () => {
  const env = { SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_TLS_MODE: "none", CONTACT_FROM_EMAIL: "noreply@globesecure.ca" };
  assert.deepEqual(await sendMail({ to: "a@b.ca", subject: "x", text: "y" }, env), { ok: false, reason: "transport_error" });
});
