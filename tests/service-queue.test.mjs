import test from "node:test";
import assert from "node:assert/strict";
import { parseServiceQueue } from "../lib/client-requests.mjs";

const after = "9ee48a74-339f-47d4-a34b-a60b5026835a";
const parse = query => parseServiceQueue(new URLSearchParams(query));

test("clients and supervisors can request all records or an exact workflow state", () => {
  assert.deepEqual(parse(""), { after: null, status: null });
  assert.deepEqual(parse({ after }), { after, status: null });
  for (const status of ["submitted", "acknowledged", "closed"]) {
    assert.deepEqual(parse({ status }), { after: null, status });
    assert.deepEqual(parse({ after, status }), { after, status });
  }
});

test("reject invalid queues instead of silently broadening a request", () => {
  for (const query of ["status", "status=all", "status=Submitted", "status=closed%20",
    "status=submitted&status=closed", "after="+after+"&%61fter="+after, "after=", "after=4",
    "tenant_id=elsewhere", "author_sub=other", "scope=supervision", "limit=201",
    "status=closed&after=00000000-0000-0000-0000-000000000000"]) {
    assert.equal(parse(query), null, query);
  }
});

test("the timeline flag is explicit, unique and compatible with filtered pages", () => {
  assert.deepEqual(parse("timeline=1"), { after: null, status: null, timeline: true });
  assert.deepEqual(parse({ timeline: "1", after, status: "closed" }), { after, status: "closed", timeline: true });
  for (const query of ["timeline", "timeline=0", "timeline=true", "timeline=01", "timeline=1&%74imeline=1",
    "timeline=1&author_sub=other", "timeline=1&status=all", "timeline=1&after="]) {
    assert.equal(parse(query), null, query);
  }
});
