import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { BodyInputError, bodyFailure, readJsonBody, readPublicJsonBody } from "../lib/read-json.mjs";

const bytes = text => new TextEncoder().encode(text);
const marker = "private-test-value";

function fixture(chunks, stall = false) {
  const controller = new AbortController();
  const waiting = Promise.withResolvers();
  const timers = new Map();
  const delays = [];
  let index = 0;
  let cancelled = 0;
  const clock = {
    setTimeout(fn, ms) {
      const id = delays.push(ms);
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  const body = new ReadableStream({
    pull(source) {
      if (index < chunks.length) source.enqueue(chunks[index++]);
      else if (stall) waiting.resolve();
      else source.close();
    },
    cancel() {
      cancelled++;
      return new Promise(() => {}); // A stalled cleanup must never delay the response.
    },
  }, { highWaterMark: 0 });
  let readers = 0;
  const getReader = body.getReader.bind(body);
  body.getReader = (...args) => { readers++; return getReader(...args); };
  const request = { headers: new Headers({ "Content-Type": "application/json" }), body, signal: controller.signal };
  return {
    headers: request.headers,
    read: () => readPublicJsonBody(request, clock),
    abort: () => controller.abort(new Error(marker)),
    waiting: waiting.promise,
    expire() {
      assert.equal(timers.size, 1);
      const [[id, fire]] = timers;
      timers.delete(id);
      fire();
    },
    check({ cancel = false, before = false } = {}) {
      assert.equal(body.locked, false);
      assert.equal(timers.size, 0);
      assert.equal(getEventListeners(controller.signal, "abort").length, 0);
      assert.equal(readers, before ? 0 : 1);
      assert.deepEqual(delays, before ? [] : [15_000]);
      if (before) assert.equal(index, 0);
      if (cancel) assert.equal(cancelled, 1);
    },
  };
}

async function rejectsWith(result, status) {
  await assert.rejects(result, error => {
    assert.ok(error instanceof BodyInputError);
    assert.equal(error.status, status);
    assert.equal(bodyFailure(error).status, status);
    assert.doesNotMatch(error.message, /private-test-value/);
    return true;
  });
}

test("a caller that already disconnected gets 408 before any input is consumed", async () => {
  const input = fixture([bytes("{}")]);
  input.abort();
  await rejectsWith(input.read(), 408);
  input.check({ before: true });
});

test("public JSON accepts one UTF-8 media type and optional identity encoding", async () => {
  for (const [type, encoding] of [
    ["application/json", null],
    ["application/json; charset=utf-8", "identity"],
    ['Application/JSON \t; Charset = "UTF-8"', " \tIdEnTiTy "]
  ]) {
    const input = fixture([bytes('{"message":"été"}')]);
    input.headers.set("Content-Type", type);
    if (encoding !== null) input.headers.set("Content-Encoding", encoding);
    assert.deepEqual(await input.read(), { message: "été" });
    input.check();
  }
});

test("ambiguous public type or encoding cancels the upload before a reader or timer starts", async () => {
  for (const [name, values] of [
    ["Content-Type", [
      null, "", "text/plain", "application/problem+json", "application/json; charset=utf-16",
      "application/json; charset=UTF-8; charset=UTF-8", "application/json; charset=utf-8; extra=x",
      'application/json; charset="utf-8', "application/json, text/plain", "application/json;"
    ]],
    ["Content-Encoding", ["", "gzip", "br", "identity, gzip", '"identity"', "identity; q=1"]]
  ]) {
    for (const value of values) {
      const input = fixture([bytes("{}")]);
      if (value === null) input.headers.delete(name);
      else input.headers.set(name, value);
      await rejectsWith(input.read(), 415);
      input.check({ before: true, cancel: true });
    }
    const duplicate = fixture([bytes("{}")]);
    const valid = name === "Content-Type" ? "application/json" : "identity";
    duplicate.headers.set(name, valid);
    duplicate.headers.append(name, valid);
    await rejectsWith(duplicate.read(), 415);
    duplicate.check({ before: true, cancel: true });
  }
});

test("disconnection and partial uploads keep priority over an unsupported encoding", async () => {
  for (const status of [408, 400]) {
    const input = fixture([bytes("{}")]);
    input.headers.set("Content-Encoding", "gzip");
    if (status === 408) input.abort();
    else input.headers.set("Content-Range", "bytes 0-1/2");
    await rejectsWith(input.read(), status);
    input.check({ before: true, cancel: true });
  }
});

for (const interruption of ["abort", "deadline"]) {
  test(interruption + " ends a partial upload without waiting for stream cancellation", async () => {
    const input = fixture([bytes('{"message":"'), bytes(marker)], true);
    const result = input.read();
    await input.waiting;
    if (interruption === "abort") input.abort();
    else input.expire();
    await rejectsWith(result, 408);
    input.check({ cancel: true });
  });
}

test("a range never opens a public reader even if the fragment is valid JSON", async () => {
  for (const range of ["", "bytes 0-1/10", "bytes 0-1/2"]) {
    const input = fixture([bytes("{}")]);
    input.headers.set("Content-Range", range);
    await rejectsWith(input.read(), 400);
    input.check({ before: true, cancel: true });
  }
});

test("the public reader verifies declared bytes before accepting a complete object", async () => {
  const body = bytes('{"value":"é"}');
  const short = fixture([body]);
  short.headers.set("Content-Length", String(body.length + 1));
  await rejectsWith(short.read(), 400);
  short.check();

  const long = fixture([body, bytes(" ")], true);
  long.headers.set("Content-Length", String(body.length));
  await rejectsWith(long.read(), 400);
  long.check({ cancel: true });

  const exact = fixture(Array.from(body, byte => Uint8Array.of(byte)));
  exact.headers.set("Content-Length", String(body.length));
  assert.deepEqual(await exact.read(), { value: "é" });
  exact.check();
});

test("12,000 actual bytes are accepted across a split UTF-8 character", async () => {
  const data = { value: "é".repeat(5994) };
  const encoded = bytes(JSON.stringify(data));
  assert.equal(encoded.byteLength, 12000);
  const input = fixture([encoded.slice(0, 11), encoded.slice(11)]);
  assert.deepEqual(await input.read(), data);
  input.check();
});

test("one byte over the streaming limit fails immediately even with a valid prefix", async () => {
  const full = bytes(JSON.stringify({ value: "é".repeat(5994) }));
  const input = fixture([full, bytes(" ")], true);
  await rejectsWith(input.read(), 413);
  input.check({ cancel: true });
});

test("malformed and unfinished UTF-8 yield a generic input error", async () => {
  for (const tail of [[Uint8Array.of(0xc3), bytes('("}')], [Uint8Array.of(0xe2, 0x82)]]) {
    const input = fixture([bytes('{"text":"' + marker), ...tail]);
    await rejectsWith(input.read(), 400);
    input.check();
  }
});

test("public fields must be unique after decoding, even across chunks", async () => {
  for (const text of [
    '{"consent":false,"con\\u0073ent":true}',
    '{"private-test-value":1,"extras":[{"x":1}],"private-test-value":2}',
    '{"\\u00e9":0,"é":1}',
    '{"":1,"":1}',
    '{"__proto__":false,"__proto__":true}'
  ]) {
    const input = fixture(Array.from(bytes(text), byte => Uint8Array.of(byte)));
    await rejectsWith(input.read(), 400);
    input.check();
  }
});

test("punctuation in strings and fields nested below the form do not affect the count", async () => {
  const fields = {
    "clé : []": 'Heure 12:05, texte "consent":true et accolades }{',
    message: 'Fin avec guillemet échappé \\" puis barre \\',
    consent: true,
    more: [{ consent: false, notes: ["]", "{"] }]
  };
  for (const text of ["{}", JSON.stringify(fields, null, 2), '{"info":{"id":1,"id":2},"id":3}']) {
    const input = fixture([bytes(text)]);
    assert.deepEqual(await input.read(), JSON.parse(text));
    input.check();
  }
});

test("unrelated API readers retain their current JSON semantics", async () => {
  for (const type of ["application/json", "application/json; profile=legacy"]) {
    const request = new Request("https://api.invalid/", {
      method: "POST", headers: { "content-type": type }, body: '{"x":1,"x":2}'
    });
    assert.deepEqual(await readJsonBody(request), { x: 2 });
  }
});
