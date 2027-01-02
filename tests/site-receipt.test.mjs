import test from "node:test";
import assert from "node:assert/strict";
import { matchesSiteReceipt, saveSite } from "../lib/site-receipt.mjs";

const input = { name: "  Site test  ", city: "  Montréal " };
const stored = {
  id: "123e4567-e89b-42d3-a456-426614174001", name: "Site test", city: "Montréal", active: true,
};
const original = { ...stored, version: "2028-02-29T12:15:44.987654Z" };
const instant = "2028-02-29T12:15:45.123Z";
const created = { ...stored, created_at: instant, updated_at: instant };
const disabled = { ...stored, active: false, updated_at: instant };

test("site requests contain only normalized command fields and ignore unrelated error bodies", async () => {
  const { signal } = new AbortController();
  for (const [method, draft, command, status, site] of [
    ["POST", input, { name: original.name, city: original.city }, 201, created],
    ["PATCH", original, { action: "setActive", id: original.id, active: false, expectedVersion: original.version }, 200, disabled],
  ]) {
    let count = 0;
    const request = async (url, options) => {
      count++;
      assert.equal(url, "/api/supervision/sites");
      assert.equal(options.method, method);
      assert.equal(options.cache, "no-store");
      assert.equal(options.mode, "same-origin");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.redirect, "error");
      assert.deepEqual(JSON.parse(options.body), command);
      return { status, json: () => ({ site }) };
    };
    assert.equal(await saveSite(method, { ...draft, tenant_id: "private" }, signal, { request }), "saved");
    assert.equal(count, 1);
    for (const [code, result] of [[400, "invalid"], [403, "denied"], [503, "uncertain"],
      [409, method === "POST" ? "duplicate" : "uncertain"], [404, method === "PATCH" ? "missing" : "uncertain"]]) {
      let read = false;
      const reject = async () => ({ status: code, json() { read = true; } });
      assert.equal(await saveSite(method, draft, signal, { request: reject }), result);
      assert.equal(read, method === "PATCH" && code === 409);
    }
    for (const response of [
      { status, json: () => ({ site: { ...site, city: "Autre" } }) },
      { status, redirected: true, json: () => ({ site }) },
      { status, json() { throw Error("truncated"); } },
    ]) assert.equal(await saveSite(method, draft, signal, { request: async () => response }), "uncertain");
  }
});

test("invalid or abandoned drafts never start a site request", async () => {
  let calls = 0;
  const request = async () => { calls++; };
  const owner = new AbortController();
  assert.equal(await saveSite("POST", { name: "  " }, owner.signal, { request }), "invalid");
  assert.equal(await saveSite("PATCH", { ...original, active: "true" }, owner.signal, { request }), "invalid");
  assert.equal(await saveSite("PATCH", stored, owner.signal, { request }), "invalid");
  assert.equal(await saveSite("PATCH", { ...original, version: instant }, owner.signal, { request }), "invalid");
  assert.equal(await saveSite("PUT", input, owner.signal, { request }), "invalid");
  owner.abort();
  assert.equal(await saveSite("POST", input, owner.signal, { request }), "aborted");
  assert.equal(calls, 0);
});

test("a rejected version calls for a fresh read without resending the transition", async () => {
  const owner = new AbortController();
  for (const [body, outcome] of [[{ code: "STALE_SITE" }, "stale"], [{ code: "other" }, "uncertain"]]) {
    let calls = 0;
    const request = async () => {
      calls++;
      return { status: 409, json: () => body };
    };
    assert.equal(await saveSite("PATCH", original, owner.signal, { request }), outcome);
    assert.equal(calls, 1);
  }
});

for (const stage of ["headers", "body"]) {
  for (const reason of ["timeout", "unmount"]) {
    test("one interrupted site request, even if " + stage + " arrive after " + reason, async () => {
      const owner = new AbortController();
      const started = Promise.withResolvers();
      const late = Promise.withResolvers();
      let calls = 0;
      let alarm;
      const clock = {
        setTimeout(fn, ms) { alarm = { fn, ms }; return alarm; },
        clearTimeout(key) { if (key === alarm) alarm = null; },
      };
      const request = async (_url, { signal }) => {
        calls++;
        if (stage === "headers") {
          started.resolve(signal);
          return late.promise;
        }
        return { status: 201, json() { started.resolve(signal); return late.promise; } };
      };
      const outcome = saveSite("POST", input, owner.signal, { request, clock });
      const transport = await started.promise;
      assert.equal(alarm.ms, 15000);
      if (reason === "timeout") alarm.fn();
      else owner.abort();
      assert.equal(await outcome, reason === "timeout" ? "uncertain" : "aborted");
      assert.equal(transport.aborted, true);
      assert.equal(alarm, null);
      late.resolve(stage === "headers" ? { status: 201, json: () => ({ site: created }) } : { site: created });
      assert.equal(await outcome, reason === "timeout" ? "uncertain" : "aborted");
      assert.equal(calls, 1);
    });
  }
}

test("creation confirms the trimmed site and city and a single creation instant", () => {
  const matches = (draft, site) => matchesSiteReceipt("POST", draft, 201, { site });
  assert.equal(matches(input, created), true);
  assert.equal(matches({ ...input, city: " " }, { ...created, city: "" }), true);
  assert.equal(matches(input, { ...created, active: false }), false);
  assert.equal(matches(input, { ...created, created_at: "2028-02-29T12:15:45.122Z" }), false);
  assert.equal(matches(input, { ...created, name: input.name }), false);
  for (const invalid of [{ name: "ab" }, { name: "Site\ntest" }, { city: "x".repeat(121) }]) {
    assert.equal(matches({ ...input, ...invalid }, { ...created, ...invalid }), false);
  }
});

test("a site change must invert the original state on the same directory row", () => {
  for (const active of [true, false]) {
    const previous = { ...original, active };
    const current = { ...stored, active: !active, updated_at: instant };
    const matches = change => matchesSiteReceipt("PATCH", previous, 200, { site: { ...current, ...change } });
    assert.equal(matches({}), true);
    assert.equal(matches({ active }), false);
    assert.equal(matches({ active: String(!active) }), false);
    assert.equal(matches({ id: "123e4567-e89b-42d3-a456-426614174002" }), false);
    assert.equal(matches({ created_at: instant }), false);
  }
});

for (const [method, draft, status, site] of [["POST", input, 201, created], ["PATCH", original, 200, disabled]]) {
  test(method + " rejects wrong statuses, missing fields and unexpected data", () => {
    const matches = body => matchesSiteReceipt(method, draft, status, body);
    assert.equal(matchesSiteReceipt(method, draft, status === 201 ? 200 : 201, { site }), false);
    assert.equal(matchesSiteReceipt(method, draft, 409, { site }), false);
    for (const body of [null, [], {}, { site: null }, { site: [site] }, { site, error: "conflict" }]) {
      assert.equal(matches(body), false);
    }
    for (const key of Object.keys(site)) {
      const partial = { ...site };
      delete partial[key];
      assert.equal(matches({ site: partial }), false, key);
    }
    for (const change of [{ id: "bad" }, { name: "Autre site" }, { city: "Québec" }, { tenant_id: "private" }]) {
      assert.equal(matches({ site: { ...site, ...change } }), false);
    }
  });

  test(method + " accepts only real UTC timestamps with exactly three fractional digits", () => {
    for (const updated_at of [
      "2027-02-29T12:15:45.123Z", "2028-02-29T12:15:45Z", "2028-02-29T12:15:45.123456Z",
      "2028-02-29T07:15:45.123-05:00", "2028-02-29T24:00:00.000Z", null,
    ]) {
      const dates = method === "POST" ? { created_at: updated_at, updated_at } : { updated_at };
      assert.equal(matchesSiteReceipt(method, draft, status, { site: { ...site, ...dates } }), false);
    }
  });
}
