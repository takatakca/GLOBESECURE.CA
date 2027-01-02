import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { acceptsServiceView, acceptsSupervisorView, createServiceView, createSupervisorView } from "../lib/service-view.mjs";
import { supervisorViewFetch } from "../lib/service-view-fetch.mjs";
import { saveServiceDecision } from "../lib/service-submission.mjs";

const session = { tenant: "fixture-organization", sub: "fixture-supervisor" };
const secret = "0123456789abcdef0123456789abcdef";
const endpoint = "/api/supervision/requests";
const header = "X-Service-View";
const id = "123e4567-e89b-82d3-a456-426614174000";
const decision = { id, action: "acknowledge" };

test("supervisor and client views are not interchangeable even for the same session", () => {
  const client = createServiceView(session, secret);
  const first = createSupervisorView(session, secret);
  const second = createSupervisorView(session, secret);
  assert.notEqual(first, second);
  assert.equal(acceptsSupervisorView(session, client, secret), false);
  assert.equal(acceptsServiceView(session, first, secret), false);
  for (const view of [first, second]) {
    assert.equal(typeof view, "string");
    assert.ok(!view.includes(session.tenant) && !view.includes(session.sub) && !view.includes(secret));
    assert.equal(acceptsSupervisorView({ ...session }, view, secret), true);
    assert.equal(acceptsSupervisorView({ ...session, sub: "other" }, view, secret), false);
    assert.equal(acceptsSupervisorView({ ...session, tenant: "other" }, view, secret), false);
    assert.equal(acceptsSupervisorView(session, view, secret.toUpperCase()), false);
  }
  const altered = (first[0] === "A" ? "B" : "A") + first.slice(1);
  for (const bad of ["", "invalid", altered, first + ", " + second]) {
    assert.equal(acceptsSupervisorView(session, bad, secret), false);
  }
  assert.equal(acceptsSupervisorView(session, null, secret), true);
  assert.equal(createSupervisorView(session, secret.slice(1)), null);
  for (const invalid of [null, { tenant: session.tenant }, { sub: session.sub }]) {
    assert.equal(createSupervisorView(invalid, secret), null);
    assert.equal(acceptsSupervisorView(invalid, null, secret), false);
  }
});

test("only supervisor list, decision and state requests carry the view", async () => {
  const view = createSupervisorView(session, secret);
  const calls = [];
  const request = supervisorViewFetch(view, (url, options) => {
    calls.push({ url, ...options });
    return serviceJson({}, { headers: { [header]: view } });
  });
  const { signal } = new AbortController();
  for (const [url, init] of [
    [endpoint + "?timeline=1&status=submitted", { method: "GET" }],
    [endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(decision) }],
    [endpoint + "/state", { method: "GET", headers: { "X-Service-Request": id } }]
  ]) {
    await request(url, { ...init, signal });
    const sent = calls.at(-1);
    assert.equal(sent.url, url);
    assert.equal(sent.method, init.method);
    assert.equal(sent.body, init.body);
    assert.equal(sent.signal, signal);
    const headers = new Headers(sent.headers);
    assert.equal(headers.get(header), view);
    for (const [key, value] of new Headers(init.headers)) assert.equal(headers.get(key), value);
  }
  for (const [url, method] of [
    ["/api/client/requests", "GET"], ["https://fixture.invalid" + endpoint, "GET"],
    [endpoint, "POST"], [endpoint + "/state", "PATCH"], [endpoint + "/receipt", "GET"]
  ]) await assert.rejects(async () => request(url, { method }));
  assert.equal(calls.length, 3);
});

test("only an echoed decision confirms, while denials pass through and uncertain writes await manual lookup", async () => {
  const view = createSupervisorView(session, secret);
  const updated_at = "2026-01-01T12:00:00.000Z";
  const displayed = [{ id, status: "submitted", updated_at }];
  const saved = { request: { id, status: "acknowledged", updated_at } };
  for (const [status, echo] of [[200, view], [200, null], [200, createServiceView(session, secret)],
    [200, view + ", " + view], [401, null], [403, null]]) {
    const response = serviceJson(saved, { status, headers: echo === null ? {} : { [header]: echo } });
    const calls = [];
    const request = supervisorViewFetch(view, (_, options) => { calls.push(options.method); return response; });
    const result = await saveServiceDecision(decision, displayed, { request });
    assert.deepEqual(calls, ["PATCH"]);
    if (echo === view) assert.deepEqual(result, { confirmed: true });
    else {
      assert.equal(response.bodyUsed, false);
      assert.equal(result.confirmed, undefined);
      assert.ok(result.error);
      if (status === 200) assert.deepEqual(result.lookup, decision);
      else assert.equal(result.denied, true);
    }
  }
});
