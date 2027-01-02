import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { loadServicePage } from "../lib/service-page.mjs";
import { createServiceSubmission } from "../lib/service-submission.mjs";

const client = "/api/client/requests";
const first = "123e4567-e89b-42d3-a456-426614174001";
const second = "123e4567-e89b-42d3-a456-426614174002";
const query = { status: "submitted", service: "alarmes", path: [null] };
const form = {
  service: "alarmes", title: "Vérification du site", consent: true,
  description: "Demande fictive pour une surveillance temporaire."
};

async function fixture(operation) {
  const earlier = operation === "retry" || operation === "receipt";
  const calls = [], keys = [first, second];
  const reply = Promise.withResolvers();
  function request(path, options) {
    calls.push({ path, ...options });
    if (earlier && calls.length === 1) throw new Error("lost response");
    if (calls.length === (earlier ? 2 : 1)) return reply.promise;
    return serviceJson({ attemptId: first, request: null });
  }
  const send = createServiceSubmission(request, () => keys.shift());
  if (earlier) assert.equal((await send(form)).needsChoice, true);
  function run(signal) {
    if (operation === "queue") return loadServicePage(client, query, { request, signal });
    if (operation === "receipt") return send.checkReceipt({ signal });
    return send(form, { signal });
  }
  return { calls, reply, send, run, earlier };
}

for (const operation of ["new submission", "retry", "receipt", "queue"]) {
  test(operation + " reports a direct client denial without reading the body or repeating the request", async () => {
    for (const status of [401, 403]) {
      const { calls, reply, send, run, earlier } = await fixture(operation);
      const response = serviceJson({ error: "private-response" }, { status });
      reply.resolve(response);
      const result = await run();
      assert.equal(result.denied, true);
      assert.ok(result.error.trim());
      assert.doesNotMatch(result.error, /private-response/);
      assert.equal(result.confirmed, undefined);
      assert.equal(result.received, undefined);
      assert.equal(result.page, undefined);
      assert.equal(response.bodyUsed, false);
      assert.equal(calls.length, earlier ? 2 : 1);
      if (operation === "queue") {
        assert.equal(calls[0].path, client + "?timeline=1&status=submitted&service=alarmes");
        assert.equal(calls[0].method, "GET");
      } else if (earlier) {
        assert.equal(result.needsChoice, true);
        const choice = send.recovery();
        assert.equal(choice.needsChoice, true);
        assert.deepEqual(Object.keys(choice).sort(), ["error", "needsChoice"]);
        for (const privateValue of [first, form.title, form.description]) {
          assert.ok(!choice.error.includes(privateValue));
        }
        if (operation === "retry") assert.equal(calls[1].body, calls[0].body);
        else assert.equal(calls[1].headers["X-Request-Attempt"], first);
        const check = await send.checkReceipt();
        assert.ok(check.message);
        assert.equal(calls.length, 3);
        assert.equal(calls[2].path, client + "/receipt");
        assert.equal(calls[2].method, "GET");
        assert.equal(calls[2].headers["X-Request-Attempt"], first);
      } else {
        assert.ok(!result.needsChoice);
        assert.equal(send.recovery(), null);
        assert.equal(await send.checkReceipt(), null);
        assert.equal(calls.length, 1);
        await send(form);
        assert.deepEqual(calls.map(call => JSON.parse(call.body).attemptId), [first, second]);
      }
    }
  });

  test(operation + " ignores redirected refusals and refusals delivered after cancellation", async () => {
    for (const redirected of [true, false]) {
      const { calls, reply, run, earlier } = await fixture(operation);
      const owner = new AbortController();
      const pending = run(owner.signal);
      const response = serviceJson({ error: "private-response" }, { status: 403 });
      if (redirected) Object.defineProperty(response, "redirected", { value: true });
      else owner.abort();
      reply.resolve(response);
      const result = await pending;
      assert.equal(result?.denied, undefined);
      assert.equal(result?.confirmed, undefined);
      assert.equal(result?.received, undefined);
      assert.equal(response.bodyUsed, false);
      assert.equal(calls.length, earlier ? 2 : 1);
    }
  });
}

test("a partial refusal hides the form but cannot retire the original attempt", async () => {
  const { calls, reply, send, run } = await fixture("new submission");
  reply.resolve(new Response(null, { status: 403, headers: { "Content-Range": "bytes */100" } }));
  const result = await run();
  assert.equal(result.denied, true);
  assert.equal(send.recovery().needsChoice, true);
  assert.equal(calls.length, 1);
  await send.checkReceipt();
  assert.equal(calls[1].method, "GET");
  assert.equal(calls[1].headers["X-Request-Attempt"], first);
  send.prepareAnother();
  assert.equal(send.recovery(), null);
});
