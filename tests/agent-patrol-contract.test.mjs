import test from "node:test";
import assert from "node:assert/strict";
import { validPatrolPage } from "../lib/agent-patrol.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const due = "2026-11-01T06:30:00.123Z";
const at = ms => new Date(Date.parse(due) + ms).toISOString();
const plan = {
  id: id(1), checkpoint_label: "Entrée", site_name: "Site test", assignment_title: "Quart de nuit",
  due_at: due, grace_minutes: 15, visit_at: null, display_status: "due"
};
const page = { checked_at: due, plans: [plan], after: null, next_after: null };
const valid = (changes, checked_at = due) =>
  validPatrolPage({ ...page, checked_at, plans: [{ ...plan, ...changes }] }, []);

test("the server clock controls both inclusive edges of the patrol window", () => {
  for (const grace_minutes of [5, 15, 120]) {
    const grace = grace_minutes * 60000;
    for (const [offset, expected] of [
      [-600001, "upcoming"], [-600000, "due"], [0, "due"], [grace, "due"], [grace + 1, "overdue"]
    ]) {
      for (const display_status of ["upcoming", "due", "overdue", "suspended"]) {
        assert.equal(valid({ display_status, grace_minutes }, at(offset)),
          display_status === expected || display_status === "suspended");
      }
    }
  }
});

test("only a completed plan carries a visit, inside the window and no later than the check", () => {
  const completed = visit_at => ({ display_status: "completed", visit_at });
  for (const [offset, accepted] of [[-600001, false], [-600000, true], [900000, true], [900001, false]]) {
    assert.equal(valid(completed(at(offset)), at(1200000)), accepted);
  }
  assert.ok(valid(completed(due)));
  assert.equal(valid(completed(at(1))), false);
  assert.equal(valid(completed(null)), false);
  for (const display_status of ["due", "suspended", "cancelled", "reschedule", "constructor"]) {
    assert.equal(valid({ display_status, visit_at: due }), false);
  }
  for (const display_status of ["cancelled", "reschedule", "constructor", "Due", null])
    assert.equal(valid({ display_status }), false);
});

test("the two Montréal 01:30 occurrences are separate instants in chronological order", () => {
  const first = { ...plan, id: id(2), due_at: "2026-11-01T05:30:00.123Z", display_status: "overdue" };
  assert.ok(validPatrolPage({ ...page, plans: [first, plan] }, []));
  assert.equal(validPatrolPage({ ...page, plans: [plan, first] }, []), false);
  assert.equal(valid({ display_status: "completed", visit_at: first.due_at }), false);
});

test("a page must echo the final requested cursor in lowercase even when empty", () => {
  const path = [id(103), id(102).toUpperCase()];
  for (const plans of [[], [plan]]) {
    const first = { ...page, plans };
    const next = { ...first, after: id(102) };
    assert.equal(validPatrolPage(first, []), true);
    assert.equal(validPatrolPage(next, []), false);
    assert.equal(validPatrolPage(next, path), true);
    for (const after of [null, id(103), id(101), id(102).toUpperCase(), id(102).replace("e", "E"), undefined]) {
      assert.equal(validPatrolPage({ ...next, after }, path), false);
    }
    const missing = { ...next };
    delete missing.after;
    assert.equal(validPatrolPage(missing, path), false);
  }
});

test("the 100th tied plan must be valid and distinct from every earlier row and cursor", () => {
  const plans = Array.from({ length: 100 }, (_, i) => ({ ...plan, id: id(i + 1) }));
  const full = { ...page, plans, next_after: id(100) };
  const next = { ...full, after: id(101) };
  assert.ok(validPatrolPage(next, [id(101)]));
  assert.ok(validPatrolPage({ ...full, next_after: null }, []));
  assert.equal(validPatrolPage(next, [id(100).toUpperCase(), id(101)]), false);
  assert.equal(validPatrolPage(next, [id(101), id(101).toUpperCase()]), false);
  for (const change of [
    { id: id(1).toUpperCase() }, { agent_sub: "private" }, { assignment_id: id(500) },
    { display_status: "overdue" }, { grace_minutes: 121 }, { checkpoint_label: "  " }
  ]) {
    const last = { ...plans.at(-1), ...change };
    assert.equal(validPatrolPage({ ...full, plans: [...plans.slice(0, -1), last], next_after: last.id }, []), false);
  }
  assert.equal(validPatrolPage({ ...full, plans: plans.slice(1) }, []), false);
  assert.equal(validPatrolPage({ ...full, plans: [...plans, { ...plan, id: id(101) }], next_after: null }, []), false);
});

test("the envelope and plan require exactly their display fields and canonical UTC timestamps", () => {
  assert.equal(validPatrolPage({ ...page, tenant_id: "private" }, []), false);
  for (const key of Object.keys(page)) {
    const partial = { ...page };
    delete partial[key];
    assert.equal(validPatrolPage(partial, []), false, key);
  }
  for (const key of Object.keys(plan)) {
    const partial = { ...plan };
    delete partial[key];
    assert.equal(validPatrolPage({ ...page, plans: [partial] }, []), false, key);
  }
  for (const bad of ["2026-11-01T06:30:00Z", "2026-11-01T06:30:00.12Z", "2026-11-01T06:30:00.1230Z",
    "2026-11-01T01:30:00.123-05:00", "2026-11-31T06:30:00.123Z"]) {
    assert.equal(validPatrolPage({ ...page, plans: [], checked_at: bad }, []), false);
    assert.equal(valid({ due_at: bad, display_status: "suspended" }), false);
    assert.equal(valid({ display_status: "completed", visit_at: bad }), false);
  }
});
