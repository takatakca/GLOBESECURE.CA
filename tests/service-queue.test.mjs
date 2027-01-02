import test from "node:test";
import assert from "node:assert/strict";
import { parseServiceQueue, serviceLabels, serviceMilestones } from "../lib/client-requests.mjs";
import { serviceDay, formatServiceTime } from "../lib/service-day.mjs";

const after = "9ee48a74-339f-47d4-a34b-a60b5026835a";
const parse = query => parseServiceQueue(new URLSearchParams(query));

test("day is a single real calendar date independent of the host time zone", () => {
  for (const day of ["0001-01-01", "2028-02-29", "9999-12-31"]) {
    assert.deepEqual(parse({ day, status: "closed", service: "alarmes", timeline: "1", after }),
      { day, status: "closed", service: "alarmes", timeline: true, after });
  }
  for (const day of ["", "0000-01-01", "2027-02-29", "2027-03-32", "2027-2-01", "2027-01-01 ",
    "2027-01-01T05:00Z", "2027-01-01\n"]) assert.equal(parse({ day }), null);
  assert.equal(parse("day=2028-02-29&%64ay=2028-02-29"), null);
});

test("the Montréal calendar spans both clock changes and distinguishes the repeated hour", () => {
  for (const [day, start, end] of [
    ["2026-03-08", "2026-03-08T05:00:00Z", "2026-03-09T04:00:00Z"],
    ["2026-11-01", "2026-11-01T04:00:00Z", "2026-11-02T05:00:00Z"]
  ]) {
    assert.notEqual(serviceDay(Date.parse(start) - 1), day);
    assert.equal(serviceDay(start), day);
    assert.equal(serviceDay(Date.parse(end) - 1), day);
    assert.notEqual(serviceDay(end), day);
  }
  assert.notEqual(formatServiceTime("2026-11-01T05:30:00Z"), formatServiceTime("2026-11-01T06:30:00Z"));
});

test("only supported service codes can narrow a workflow page", () => {
  const codes = ["evenementiel", "sante", "entreprises", "chantiers", "commerces", "alarmes", "autre"];
  assert.deepEqual(Object.keys(serviceLabels), codes);
  for (const service of codes) {
    assert.deepEqual(parse({ service }), { after: null, status: null, service });
    assert.deepEqual(parse({ service, status: "closed", after, timeline: "1" }),
      { service, status: "closed", after, timeline: true });
  }
  for (const query of ["service=", "service=chantiers%20", "service=constructor", "service=Santé",
    "service=sante&%73ervice=sante", "service=autre&author_sub=other"]) assert.equal(parse(query), null);
});

test("history reflects completed stages without guessing dates from last update or disclosing notes", () => {
  const item = { created_at: "2027-01-01T23:00:00.000Z", acknowledged_at: "2027-01-01T23:01:00.000Z",
    closed_at: "2027-01-02T01:30:00.000Z", updated_at: "2027-01-03T01:30:00.000Z",
    internal_note: "synthetic", actor_sub: "fixture-reviewer" };
  const expected = [
    { label: "Réception", at: item.created_at },
    { label: "Prise en charge", at: item.acknowledged_at },
    { label: "Clôture", at: item.closed_at }
  ];
  for (const [index, status] of ["submitted", "acknowledged", "closed"].entries()) {
    assert.deepEqual(serviceMilestones({ ...item, status }), expected.slice(0, index + 1));
  }
  const imported = { ...item, status: "closed", acknowledged_at: null, closed_at: "invalid" };
  assert.deepEqual(serviceMilestones(imported).map(step => step.at), [item.created_at, null, null]);
});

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
