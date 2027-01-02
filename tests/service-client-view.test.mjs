import test from "node:test";
import assert from "node:assert/strict";
import { createServiceView, acceptsServiceView } from "../lib/service-view.mjs";
import { serviceViewFetch } from "../lib/service-view-fetch.mjs";
import { watchServicePage } from "../lib/service-visibility.mjs";
import { canActOnServicePage } from "../lib/service-page.mjs";

const session = { tenant: "fixture-organization", sub: "fixture-client" };
const secret = "0123456789abcdef0123456789abcdef";
const endpoint = "/api/client/requests";
const header = "X-Service-View";
const options = { mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store" };

test("a restored page must verify the original view again before enabling the draft", async () => {
  const doc = new EventTarget();
  const win = new EventTarget();
  const query = { status: "", path: [null] };
  const view = createServiceView(session, secret);
  const page = { requests: [], next_after: null };
  let echo = view;
  let publication = Promise.withResolvers();
  const request = serviceViewFetch(view, () => Response.json(page, {
    headers: { [header]: echo, "Cache-Control": "private, no-store" }
  }));
  const dispose = watchServicePage(endpoint, query, value => publication.resolve(value), { doc, win, request });
  try {
    const first = await publication.promise;
    assert.equal(canActOnServicePage(query, first), true);
    for (const next of [createServiceView(session, secret), view]) {
      publication = Promise.withResolvers();
      win.dispatchEvent(new Event("pagehide"));
      assert.equal(await publication.promise, null);
      assert.equal(first.signal.aborted, true);
      echo = next;
      publication = Promise.withResolvers();
      win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      const restored = await publication.promise;
      assert.equal(canActOnServicePage(query, restored), next === view);
    }
  } finally {
    dispose();
  }
});

test("each view is opaque and bound to both session identities and the injected key", () => {
  const first = createServiceView(session, secret);
  const second = createServiceView(session, secret);
  assert.equal(typeof first, "string");
  assert.ok(first.length > 0);
  assert.notEqual(first, second);
  for (const value of [first, second]) {
    assert.ok(!value.includes(session.sub) && !value.includes(session.tenant) && !value.includes(secret));
    assert.equal(acceptsServiceView({ ...session }, value, secret), true);
    assert.equal(acceptsServiceView({ ...session, sub: "other-client" }, value, secret), false);
    assert.equal(acceptsServiceView({ ...session, tenant: "other-organization" }, value, secret), false);
    assert.equal(acceptsServiceView(session, value, secret.toUpperCase()), false);
    assert.equal(acceptsServiceView(session, value, secret.slice(1)), false);
  }
  const altered = (first[0] === "A" ? "B" : "A") + first.slice(1);
  for (const value of ["", "unknown", altered, first + ", " + second, first + ", " + first]) {
    assert.equal(acceptsServiceView(session, value, secret), false);
  }
  assert.equal(acceptsServiceView(session, null, secret), true);
  assert.equal(createServiceView(session, secret.slice(1)), null);
  for (const invalid of [null, {}, { sub: session.sub }, { tenant: session.tenant }, { ...session, sub: "" }]) {
    assert.equal(createServiceView(invalid, secret), null);
    assert.equal(acceptsServiceView(invalid, null, secret), false);
    assert.equal(acceptsServiceView(invalid, first, secret), false);
  }
});

test("client requests carry the view alongside their original headers, payload and cancellation signal", async () => {
  const view = createServiceView(session, secret);
  const calls = [];
  const wrapped = serviceViewFetch(view, (path, init) => {
    calls.push({ path, init });
    return Response.json({}, { status: init.method === "POST" ? 201 : 200, headers: { [header]: view } });
  });
  const owner = new AbortController();
  const attempt = "123e4567-e89b-42d3-a456-426614174001";
  for (const [path, init] of [
    [endpoint + "?timeline=1&status=closed", { method: "GET" }],
    [endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }],
    [endpoint + "/receipt", { method: "GET", headers: { "X-Request-Attempt": attempt } }]
  ]) {
    const result = await wrapped(path, { ...options, ...init, signal: owner.signal });
    assert.equal(result.status, init.method === "POST" ? 201 : 200);
    const sent = calls.at(-1);
    assert.equal(sent.path, path);
    assert.equal(sent.init.method, init.method);
    assert.equal(sent.init.body, init.body);
    assert.equal(sent.init.signal, owner.signal);
    const headers = new Headers(sent.init.headers);
    assert.equal(headers.get(header), view);
    for (const [name, value] of new Headers(init.headers)) assert.equal(headers.get(name), value);
  }
  assert.equal(calls.length, 3);
});

test("other origins, routes and methods cannot receive a view", async () => {
  let calls = 0;
  const wrapped = serviceViewFetch(createServiceView(session, secret), () => { calls++; });
  for (const [path, method] of [
    ["https://fixture.invalid" + endpoint, "GET"], ["/api/supervision/requests", "GET"],
    [endpoint + "-other", "GET"], [endpoint + "/receipt", "POST"], [endpoint, "PATCH"]
  ]) await assert.rejects(async () => wrapped(path, { ...options, method }));
  assert.equal(calls, 0);
});

test("every 2xx needs the exact view echo and HTTP errors pass through without one", async () => {
  const view = createServiceView(session, secret);
  const other = createServiceView(session, secret);
  for (const status of [200, 201, 204, 206]) {
    for (const echo of [null, "", other, view + ", " + other]) {
      const response = new Response(null, { status, headers: echo === null ? {} : { [header]: echo } });
      const wrapped = serviceViewFetch(view, () => response);
      await assert.rejects(async () => wrapped(endpoint, { ...options, method: status === 201 ? "POST" : "GET" }));
    }
  }
  for (const status of [400, 401, 403, 409, 429, 503]) {
    const response = Response.json({ error: "fixture" }, { status });
    const wrapped = serviceViewFetch(view, () => response);
    assert.equal(await wrapped(endpoint, { ...options, method: "GET" }), response);
    assert.equal(response.bodyUsed, false);
  }
});
