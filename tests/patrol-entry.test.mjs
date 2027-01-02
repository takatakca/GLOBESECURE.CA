import test from "node:test";
import assert from "node:assert/strict";
import { extractCode, patrolFrame, patrolPayload, patrolShift, visitOutcome } from "../lib/patrol-entry.mjs";

const id = "123e4567-e89b-42d3-a456-426614174000";
const active = { id, started_at: "2027-01-01T22:00:00Z" };
const code = "x".repeat(32);
const url = "https://globesecure.ca/?code=" + code;

test("a frame returns one distinct marker or a reason without any marker text", () => {
  const read = (...values) => patrolFrame(values.map(rawValue => ({ rawValue })));
  assert.deepEqual(read(), { kind: "empty" });
  assert.deepEqual(read(null, undefined, "?", url + "&code=" + code), { kind: "empty" });
  assert.deepEqual(read(code, " " + code, url, "bad"), { kind: "single", code });
  // Marker values are case sensitive, unlike the host name of a URL.
  assert.deepEqual(read(code, code.toUpperCase(), url), { kind: "ambiguous" });
  assert.deepEqual(read(url.toUpperCase().replace("?CODE=", "?code="), url), { kind: "ambiguous" });
  assert.deepEqual(read(code, url.replace("globesecure.ca", "other.example")), { kind: "single", code });
});

test("accept a manual value or one unambiguous first-party QR value without fetching its URL", () => {
  assert.equal(extractCode(" " + code + " "), code);
  assert.equal(extractCode(url), code);
  for (const raw of [[code], "", code.slice(1), url + "&code=" + code,
    url.replace("https:", "http:"), url.replace("globesecure.ca", "other.example"),
    url.replace("//", "//name@")]) assert.equal(extractCode(raw), "");
});

test("a visit cannot be prepared without the verified shift displayed at capture", () => {
  const shift = patrolShift({ active: { ...active, tenant_id: "ignored" } });
  assert.deepEqual(shift, active);
  assert.deepEqual(patrolPayload(url, shift), { code, shiftId: id });
  assert.equal(patrolPayload(code, patrolShift({ active: null })), null);
  assert.equal(patrolPayload(code, { id: [id] }), null);
  assert.equal(patrolPayload("incomplete", shift), null);
  for (const data of [{}, null, { active: { id } }, { active: { ...active, id: [id] } }])
    assert.throws(() => patrolShift(data));
});

test("only a confirmed new visit or a known duplicate is treated as recorded", () => {
  const expected = { shiftId: id, attemptId: "123e4567-e89b-42d3-a456-426614174001" };
  const visit = { id: "123e4567-e89b-42d3-a456-426614174002", label: "Entrée", site_name: "Édifice",
    visited_at: "2027-01-01T22:10:00.000Z" };
  const duplicate = { ...expected, reason: "already_recorded", error: "Déjà enregistré." };
  assert.equal(visitOutcome(201, { ...expected, visit }, expected), "recorded");
  assert.equal(visitOutcome(409, duplicate, expected), "duplicate");
  for (const change of [{ shiftId: visit.id }, { attemptId: visit.id }, { shiftId: null },
    { attemptId: undefined }, { code }, { tenant_id: "other" }]) {
    assert.equal(visitOutcome(201, { ...expected, visit, ...change }, expected), "unknown");
    assert.equal(visitOutcome(409, { ...duplicate, ...change }, expected), "unknown");
  }
  for (const change of [{ label: "" }, { site_name: null }, { code }, { id: [] },
    { visited_at: "2027-02-29T00:00:00.000Z" }]) {
    assert.equal(visitOutcome(201, { ...expected, visit: { ...visit, ...change } }, expected), "unknown");
  }
  assert.equal(visitOutcome(201, { visit: { id } }, expected), "unknown");
  assert.equal(visitOutcome(201, {}), "unknown");
  assert.equal(visitOutcome(409, { reason: "already_recorded" }), "unknown");
  assert.equal(visitOutcome(409, { reason: "shift_changed" }), "verify");
  assert.equal(visitOutcome(409, {}), "verify");
  assert.equal(visitOutcome(403, {}), "denied");
  assert.equal(visitOutcome(404, {}), "invalid");
  assert.equal(visitOutcome(503, {}), "unknown");
});
