import test from "node:test";
import assert from "node:assert/strict";
import { planIncident } from "../lib/incident-review.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const first = "bbb00000-1111-4000-9000-111111111111";
const second = "ccc00000-1111-4000-9000-111111111111";
const otherShift = "ddd00000-1111-4000-9000-111111111111";
const draft = { shiftId, category: "safety", summary: "Une porte temporairement bloquée." };
const previous = Object.freeze({ ...draft, attemptId: first });
const edited = { ...draft, summary: "La porte est maintenant dégagée." };
const padded = input => ({ ...input, summary: " \n" + input.summary + "\t " });

function withoutNewKey(input, prior, approval = null) {
  let calls = 0;
  const result = planIncident(input, prior, approval, () => { calls++; return second; });
  assert.equal(calls, 0);
  return result;
}

test("invalid incident fields or a missing shift cannot start an attempt", () => {
  for (const input of [
    null, {}, { category: draft.category, summary: draft.summary }, { ...draft, shiftId: "invalid" },
    { ...draft, category: "unknown" }, { ...draft, summary: "too short" }, { ...draft, summary: "x".repeat(4001) }
  ]) assert.deepEqual(withoutNewKey(input, null), { kind: "invalid" });
});

test("the first submission normalizes text and an exact retry keeps the same key", () => {
  const initial = planIncident(padded(draft), null, null, () => first);
  assert.deepEqual(initial, { kind: "send", body: previous });
  assert.deepEqual(withoutNewKey(draft, previous), initial);
  assert.deepEqual(withoutNewKey(padded(draft), previous), initial);
});

test("text and category edits require review before generating a new key", () => {
  for (const input of [edited, { ...draft, category: "access" }]) {
    const review = withoutNewKey(input, previous);
    assert.equal(review.kind, "review");
    assert.ok(review.proposal);
    let calls = 0;
    const result = planIncident(padded(input), previous, review.proposal, () => { calls++; return second; });
    assert.deepEqual(result, { kind: "send", body: { ...input, attemptId: second } });
    assert.equal(calls, 1);
  }
});

test("approval expires if the edit, shift or previous attempt changes before confirmation", () => {
  for (const [input, prior] of [
    [null, previous], [draft, previous], [{ ...edited, summary: edited.summary + " Suite." }, previous],
    [{ ...edited, category: "other" }, previous], [{ ...edited, shiftId: otherShift }, previous],
    [edited, null], [edited, { ...previous, attemptId: second }],
    [edited, { ...previous, shiftId: otherShift }], [edited, { ...previous, category: "other" }],
    [edited, { ...previous, summary: draft.summary + " Suite." }]
  ]) {
    const { proposal } = withoutNewKey(edited, previous);
    assert.deepEqual(withoutNewKey(input, prior, proposal), { kind: "expired" });
  }
  assert.deepEqual(withoutNewKey({ ...draft, shiftId: otherShift }, previous), { kind: "expired" });
});

test("a broken key generator cannot submit either a new or a reviewed incident", () => {
  const review = withoutNewKey(edited, previous);
  assert.deepEqual(planIncident(edited, previous, review.proposal, () => first), { kind: "unavailable" });
  assert.deepEqual(withoutNewKey(edited, previous, {}), { kind: "expired" });
  for (const makeId of [() => null, () => "bad-key", () => { throw new Error("fixture"); }]) {
    assert.deepEqual(planIncident(draft, null, null, makeId), { kind: "unavailable" });
    const { proposal } = withoutNewKey(edited, previous);
    assert.deepEqual(planIncident(edited, previous, proposal, makeId), { kind: "unavailable" });
  }
});
