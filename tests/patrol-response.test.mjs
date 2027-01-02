import test from "node:test";
import assert from "node:assert/strict";
import { validPatrolResponse } from "../lib/patrol-response.mjs";

function reply({ status = 200, type = "application/json", cache = "private, no-store",
  redirected = false, range } = {}) {
  const headers = new Headers();
  if (type !== null) headers.set("Content-Type", type);
  if (cache !== null) headers.set("Cache-Control", cache);
  if (range !== undefined) headers.set("Content-Range", range);
  return { status, headers, redirected };
}

test("only a complete response with the requested 200 or 201 status is eligible", () => {
  assert.equal(validPatrolResponse(null), false);
  assert.equal(validPatrolResponse({ status: 200 }), false);
  assert.equal(validPatrolResponse(reply()), true);
  assert.equal(validPatrolResponse(reply({ status: 201 })), false);
  assert.equal(validPatrolResponse(reply(), 201), false);
  for (const status of [200, 201]) {
    assert.equal(validPatrolResponse(reply({ status }), status), true);
    assert.equal(validPatrolResponse(reply({ status, redirected: true }), status), false);
    for (const range of ["", "bytes 0-31/64", "bytes */64"]) {
      assert.equal(validPatrolResponse(reply({ status, range }), status), false);
    }
  }
  for (const status of [204, 206, 302, 403, 500, "200"]) {
    assert.equal(validPatrolResponse(reply({ status })), false);
    assert.equal(validPatrolResponse(reply({ status }), status), false);
  }
});

test("the only permitted JSON parameter is one optional UTF-8 charset", () => {
  for (const type of ["application/json", "application/json;charset=UTF-8", 'Application/JSON; Charset="utf-8"']) {
    assert.equal(validPatrolResponse(reply({ type })), true, type);
  }
  for (const type of [
    null, "", "text/json", "application/problem+json", "application/jsonp",
    "application/json, application/json", "application/json; charset=utf-16",
    'application/json; charset="utf-8', "application/json; charset=utf-8; charset=utf-8",
    "application/json; profile=task"
  ]) assert.equal(validPatrolResponse(reply({ type })), false, String(type));
});

test("cache control needs a standalone no-store directive and cannot permit public caching", () => {
  for (const cache of ["no-store", "private, no-store", "NO-STORE, private, max-age=0",
    "private, no-cache, no-store, max-age=0, must-revalidate"]) {
    assert.equal(validPatrolResponse(reply({ cache })), true, cache);
  }
  for (const cache of [
    null, "", "private", "private, no-cache", "private, x-no-store", "no-store=true",
    "no-store, PUBLIC", "public, private, no-store", 'extension="no-store"',
    'private, extension="one, no-store, two"', 'private, extension="one\\", no-store, two"'
  ]) assert.equal(validPatrolResponse(reply({ cache })), false, String(cache));
});
