import test from "node:test";
import assert from "node:assert/strict";
import { reviewAgentLabel, reviewDetails } from "../lib/timesheet-detail.mjs";

const row = Object.freeze({
  id: "123e4567-e89b-42d3-a456-426614174000", agent_sub: "agent\nA\u202E",
  started_at: "2024-02-29T23:59:59.123Z", stopped_at: "2024-03-01T01:59:59.456Z",
  hours: 2, review_status: "approved", review_version: "9007199254740993"
});

test("agent labels distinguish exact identities without letting invisible characters control the display", () => {
  assert.equal(reviewAgentLabel("agent"), "agent");
  const identities = [
    "agent", "Agent", " agent", "agent ", "agent  ", "agent\u00a0", "agent\t", "agent\n",
    "agent\u0000", "agent\u200b", "agent\u200d", "agent\u202e", "agent\u2066", "agent\u2028",
    "agent\\n", "agent\\u0000", "agent\\u200B", "agent\\u202E", "agent\\u{202E}",
    "agent-é", "agent-e\u0301"
  ];
  const labels = identities.map(value => reviewAgentLabel(value));
  assert.equal(new Set(labels).size, identities.length);
  for (const label of labels) {
    assert.equal(typeof label, "string");
    assert.doesNotMatch(label, /[\p{Cc}\p{Cf}\p{White_Space}]/u);
  }
});

test("the confirmation identifies the exact shift, full version and UTC milliseconds across midnight", () => {
  const { prompt, actionLabel, decision } = reviewDetails(row);
  for (const text of [row.id, row.review_version, reviewAgentLabel(row.agent_sub),
    "2024-02-29 23:59:59.123", "2024-03-01 01:59:59.456", "UTC"]) assert.ok(prompt.includes(text), text);
  assert.ok(!prompt.includes(row.agent_sub));
  assert.match(prompt, /approuvé/i);
  assert.match(prompt, /retirer/i);
  assert.match(actionLabel, /retirer/i);
  assert.ok(actionLabel.includes(row.id));
  assert.ok(actionLabel.includes(reviewAgentLabel(row.agent_sub)));
  assert.deepEqual(decision, {
    shiftId: row.id, expectedVersion: row.review_version, action: "revoke", status: "revoked", note: ""
  });
});

test("identically timed shifts remain distinct, including a new approval after withdrawal", () => {
  const alternate = { ...row, id: "123e4567-e89b-42d3-a456-426614174001" };
  const a = reviewDetails(row), b = reviewDetails(alternate);
  assert.notEqual(a.prompt, b.prompt);
  assert.notEqual(a.actionLabel, b.actionLabel);
  assert.ok(b.actionLabel.includes(alternate.id));
  assert.equal(b.decision.shiftId, alternate.id);
  for (const [review_status, review_version, state] of [
    ["unreviewed", "0", /non vérifié|à vérifier/i], ["revoked", "2", /retirée/i]
  ]) {
    const { prompt, actionLabel, decision } = reviewDetails({ ...alternate, review_status, review_version });
    assert.match(prompt, state);
    assert.match(prompt, /approuver/i);
    assert.match(actionLabel, /approuver/i);
    assert.ok(actionLabel.includes(alternate.id));
    assert.deepEqual(decision, {
      shiftId: alternate.id, expectedVersion: review_version, action: "approve", status: "approved", note: ""
    });
  }
});

test("the warning gives the exact shared interval but the decision still targets only the reviewed shift", () => {
  const other = { ...row, id: "123e4567-e89b-42d3-a456-426614174001",
    started_at: "2024-03-01T00:59:59.455Z", stopped_at: "2024-03-01T02:59:59.455Z" };
  for (const review_status of ["unreviewed", "approved", "revoked"]) {
    const current = { ...row, review_status };
    const plain = reviewDetails(current);
    const warned = reviewDetails(current, other);
    assert.equal(plain.warning, null);
    assert.doesNotMatch(plain.prompt, /chevauchement/i);
    assert.deepEqual(warned.decision, plain.decision);
    assert.ok(!JSON.stringify(warned.decision).includes(other.id));
    for (const text of [warned.warning, warned.actionLabel, warned.prompt]) {
      assert.match(text, /chevauchement/i);
      assert.ok(text.includes(other.id));
      assert.ok(text.includes("2024-03-01 00:59:59.455"));
      assert.ok(text.includes("2024-03-01 01:59:59.456"));
      assert.ok(!text.includes("02:59:59.455"));
      assert.ok(!text.includes(other.agent_sub));
    }
  }
});

test("a mismatched overlap example cannot appear on a confirmation", () => {
  const other = { ...row, id: "123e4567-e89b-42d3-a456-426614174001" };
  for (const change of [
    { id: row.id }, { agent_sub: row.agent_sub + " " }, { hours: 4 }, { tenant: "other" },
    { started_at: row.stopped_at, stopped_at: "2024-03-01T03:59:59.456Z" },
    { started_at: row.started_at, stopped_at: row.started_at, hours: 0 }
  ]) assert.equal(reviewDetails(row, { ...other, ...change }), null);
});

test("a related shift from another status is read-only and shows its own version and full times", () => {
  const other = Object.freeze({ ...row, id: "123e4567-e89b-42d3-a456-426614174002",
    started_at: "2024-03-01T00:59:59.456Z", stopped_at: "2024-03-01T03:14:59.456Z",
    hours: 2.25, review_status: "revoked", review_version: "9007199254740994" });
  const plain = reviewDetails(row);
  const current = reviewDetails(row, other);
  assert.equal(plain.comparison, null);
  assert.deepEqual(current.comparison, {
    reference: "Quart " + other.id, start: other.started_at, stop: other.stopped_at,
    hours: "2.25 h", status: "Approbation retirée", version: "Version 9007199254740994"
  });
  assert.equal(current.action, "Retirer");
  assert.equal(current.status, "Approuvé");
  assert.equal(current.hours, "2.00 h");
  assert.deepEqual(current.decision, plain.decision);
  assert.equal(Object.hasOwn(current.comparison, "agent_sub"), false);
});

test("an invalid shift cannot produce a confirmation or a decision", () => {
  for (const input of [null, [], {}]) assert.equal(reviewDetails(input), null);
  for (const change of [
    { note: "private" }, { id: row.id.toUpperCase() }, { agent_sub: "  " }, { hours: 3 },
    { started_at: "2024-02-30T23:59:59.123Z" }, { stopped_at: "2024-03-01T01:59:59Z" },
    { review_status: "unknown" }, { review_version: "01" }, { review_version: "9223372036854775807" }
  ]) assert.equal(reviewDetails({ ...row, ...change }), null);
  for (const field of Object.keys(row)) {
    const partial = { ...row };
    delete partial[field];
    assert.equal(reviewDetails(partial), null, field);
  }
});
