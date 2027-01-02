import test from "node:test";
import assert from "node:assert/strict";
import { createSubmission } from "../lib/public-intake.mjs";

const receipt = '{"ok":true}';
const maximum = receipt.padEnd(1024, " ");
const encoder = new TextEncoder();

function fields(endpoint) {
  const form = new FormData();
  form.set("name", "Formulaire test");
  form.set("email", "form@example.test");
  form.set("message", "Texte fictif pour un essai local.");
  form.set("consent", "on");
  if (endpoint === "/api/contact") form.set("service", "evenementiel");
  else form.set("interest", "agent");
  return form;
}

function reply(chunks, type = "application/json", length, encoding) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (type !== null) headers.set("Content-Type", type);
  if (length !== undefined) headers.set("Content-Length", length);
  if (encoding) headers.set("Content-Encoding", encoding);
  const body = new ReadableStream({
    start(controller) {
      for (const part of chunks) controller.enqueue(typeof part === "string" ? encoder.encode(part) : part);
      controller.close();
    },
  });
  return new Response(body, { status: 201, headers });
}

async function requireReview(endpoint, response, label, clock) {
  const attempts = [];
  const send = createSubmission(endpoint, path => {
    attempts.push(path);
    return attempts.length === 1 ? response : reply([receipt]);
  }, clock);
  const form = fields(endpoint);
  const result = await send(form);
  assert.equal(result.ok, false, label);
  assert.equal(result.uncertain, true, label);
  assert.match(result.message, /non confirmé/, label);
  assert.doesNotMatch(result.message, /private-test-value/, label);
  assert.equal(await send(form), null, label);
  assert.equal(send.allowRetry(), true, label);
  assert.equal(send.allowRetry(), false, label);
  assert.deepEqual(attempts, [endpoint], label);
  assert.deepEqual(await send(form), { ok: true }, label);
  assert.equal(send.allowRetry(), false, label);
  assert.equal(await send(form), null, label);
  assert.deepEqual(attempts, [endpoint, endpoint], label);
}

async function requireUnreadReview(endpoint, status, headers, label) {
  let reads = 0, cancellations = 0;
  const body = new ReadableStream({
    pull(source) { reads++; source.enqueue(encoder.encode(receipt)); source.close(); },
    cancel() { cancellations++; return new Promise(() => {}); }
  }, { highWaterMark: 0 });
  const response = new Response(body, { status, headers: { "Content-Type": "application/json", ...headers } });
  // A submission timeout must not rescue a reader waiting for cancellation.
  await requireReview(endpoint, response, label, { setTimeout: () => 0, clearTimeout() {} });
  assert.equal(reads, 0, label);
  assert.equal(cancellations, 1, label);
}

for (const endpoint of ["/api/contact", "/api/careers"]) {
  test(endpoint + " cancels cacheable or ambiguous receipts without reading or waiting for cleanup", async () => {
    for (const cache of [
      null, "", "public", "private, no-cache, max-age=0", "no-store, public",
      "private, no-store, max-age=60", "s-maxage=1, no-store", "no-store, max-age=0, max-age=1",
      'private, extension="no-store"', "no-store, immutable", "private,,no-store"
    ]) {
      const headers = cache === null ? {} : { "Cache-Control": cache };
      await requireUnreadReview(endpoint, 201, headers, "Cache-Control " + cache);
    }
  });

  test(endpoint + " accepts non-cacheable JSON receipts with compatible directives", async () => {
    for (const cache of [
      "no-store", "Private, NO-STORE", "no-cache, no-store, must-revalidate",
      "no-store, no-transform, proxy-revalidate, max-age = 0, s-maxage=0"
    ]) {
      const response = reply([receipt]);
      response.headers.set("Cache-Control", cache);
      const send = createSubmission(endpoint, () => response);
      assert.deepEqual(await send(fields(endpoint)), { ok: true }, cache);
    }
  });

  test(endpoint + " never trusts partial receipts, refusals or wait times", async () => {
    for (const status of [201, 206, 400, 403, 413, 415, 429, 503]) {
      for (const range of ["", "bytes 0-10/24"]) {
        await requireUnreadReview(endpoint, status, {
          "Cache-Control": "private, no-store", "Content-Range": range, "Retry-After": "600"
        }, String(status));
      }
    }
  });

  test(endpoint + " accepts only a complete JSON receipt up to the inclusive byte limit", async () => {
    for (const response of [
      reply([receipt]),
      reply([' \t{\r\n "o', 'k" : tr', 'ue \n}\r'], "application/json; charset=utf-8"),
      reply([receipt], 'Application/JSON; Charset="UTF-8"'),
      reply([maximum.slice(0, 512), maximum.slice(512)], "application/json", "1024"),
      reply([receipt], "application/json", "11", "identity"),
      // Fetch exposes decoded bytes even when the wire length reflects compression.
      reply([maximum], "application/json", "40", "gzip"),
    ]) {
      const send = createSubmission(endpoint, () => response);
      assert.deepEqual(await send(fields(endpoint)), { ok: true });
      assert.equal(send.allowRetry(), false);
    }
  });

  test(endpoint + " requires manual review for ambiguous media types and lengths", async () => {
    for (const type of [null, "text/plain", "application/jsonp", "application/problem+json",
      "application/json, text/plain", "application/json; charset=utf-16", "application/json; charset=utf-8; extra=x"]) {
      await requireReview(endpoint, reply([receipt], type), "type " + type);
    }
    for (const length of ["10", "12", "1025", "-1", "1e2", "0x10", "11, 11", "11 bytes"]) {
      await requireReview(endpoint, reply([receipt], "application/json", length), "length " + length);
    }
    await requireReview(endpoint, reply([receipt], "application/json", "12", "identity"), "identity mismatch");
    await requireReview(endpoint, reply([receipt], "application/json", "1025", "gzip"), "oversized wire body");
    await requireReview(endpoint, reply([maximum, " "], "application/json", "40", "gzip"), "oversized decoded body");
  });

  test(endpoint + " rejects duplicate keys, malformed bytes and data after a valid prefix", async () => {
    for (const [label, chunks] of [
      ["duplicate", ['{"ok":true,"ok":true}']],
      ["contradictory", ['{"ok":false,', '"ok":true}']],
      ["escaped key", ['{"\\u006fk":true}']],
      ["invalid UTF-8", [receipt, Uint8Array.of(0xc3), Uint8Array.of(0x28)]],
      ["unfinished UTF-8", [receipt, Uint8Array.of(0xe2, 0x82)]],
      ["leading BOM", ["\ufeff", receipt]],
      ["non-JSON whitespace", ["\u00a0", receipt]],
      ["trailing content", [receipt, "private-test-value"]],
      ["single oversized chunk", [maximum + " "]],
      ["overflow after 1024", [maximum, "\n"]],
    ]) await requireReview(endpoint, reply(chunks), label);
    await requireReview(endpoint, reply([receipt, " ".repeat(1014)], "application/json", "11"), "understated length");
  });
}
