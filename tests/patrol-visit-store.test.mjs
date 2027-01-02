import test from "node:test";
import assert from "node:assert/strict";
import { recordPatrolVisit } from "../lib/patrol-visit-store.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const session = { tenant: "test-tenant", sub: "test-agent" };
const checkpoint = { id: id(1), site_id: id(2) };
const shiftId = id(3);
const assignment = { id: id(4) };
const visit = { id: id(5), visited_at: new Date("2027-01-01T12:05:00.123Z") };
const empty = { shift_ok: true, assignment_ok: true, id: null, visited_at: null, audited: false };
const recorded = { ...empty, ...visit, audited: true };

function fixture(...responses) {
  const calls = [];
  const client = {
    async query(sql, values) {
      const rows = responses[calls.length] ?? [];
      calls.push({ sql, values });
      return { rows, rowCount: rows.length };
    }
  };
  return { calls, record: () => recordPatrolVisit(client, session, checkpoint, shiftId) };
}

test("an assignment must be locked before recording a scoped visit and audit", async () => {
  const f = fixture([assignment], [recorded]);
  assert.deepEqual(await f.record(), { visit });
  assert.equal(f.calls.length, 2);
  const [lock, save] = f.calls;
  assert.match(lock.sql, /FOR\s+(?:SHARE|(?:NO KEY )?UPDATE)/i);
  for (const value of [session.tenant, session.sub, checkpoint.site_id]) assert.ok(lock.values.includes(value));
  for (const value of [session.tenant, session.sub, checkpoint.id, shiftId, assignment.id]) {
    assert.ok(save.values.includes(value));
  }
});

test("missing assignments and invalidated scopes never become duplicate receipts", async () => {
  const missing = fixture([]);
  assert.deepEqual(await missing.record(), { error: "assignment" });
  assert.equal(missing.calls.length, 1);
  for (const [change, error] of [[{ shift_ok: false }, "shift_changed"], [{ assignment_ok: false }, "assignment"]]) {
    const f = fixture([assignment], [{ ...empty, ...change }]);
    assert.deepEqual(await f.record(), { error });
    assert.equal(f.calls.length, 2);
  }
});

test("a skipped insert is a duplicate only when a fresh scoped read finds exactly one visit", async () => {
  for (const matches of [[], [visit], [visit, { ...visit, id: id(6) }]]) {
    const f = fixture([assignment], [empty], matches);
    if (matches.length === 1) assert.deepEqual(await f.record(), { error: "already_recorded" });
    else await assert.rejects(f.record());
    assert.equal(f.calls.length, 3);
    const lookup = f.calls[2];
    assert.match(lookup.sql, /\bSELECT\b/i);
    assert.doesNotMatch(lookup.sql, /\b(?:INSERT INTO|UPDATE gs_|DELETE FROM)/i);
    for (const value of [session.tenant, checkpoint.id, shiftId]) assert.ok(lookup.values.includes(value));
  }
});

test("a partial visit or audit fails without confirmation, resubmission or a duplicate lookup", async () => {
  for (const rows of [
    [], [{ ...recorded, audited: false }], [{ ...recorded, id: null }],
    [{ ...recorded, visited_at: null }], [{ ...empty, audited: true }]
  ]) {
    const f = fixture([assignment], rows, [visit]);
    await assert.rejects(f.record());
    assert.equal(f.calls.length, 2);
  }
});
