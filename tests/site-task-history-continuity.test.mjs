import test from "node:test";
import assert from "node:assert/strict";
import { validTaskHistory } from "../lib/site-task-history.mjs";

const created = {
  version: 1, action: "create", actor_sub: "supervisor", proof: "",
  title: "Entrée du site", instructions: "Vérifier la porte.",
  due_at: "2027-04-01T20:00:00.123456Z", created_at: "2027-04-01T10:00:00.000Z"
};
const revised = {
  ...created, version: 2, action: "revise", title: "Sortie du site",
  instructions: "Vérifier la barrière.", due_at: "2027-04-01T21:30:00.123456Z"
};
const journal = [
  created,
  { ...created, action: "acknowledge", actor_sub: "agent", due_at: "2027-04-01T16:00:00.123456-04:00" },
  revised,
  { ...revised, action: "acknowledge", actor_sub: "agent", due_at: "2027-04-01T17:30:00.123456-04:00" },
  { ...revised, action: "complete", actor_sub: "agent", proof: "Barrière vérifiée." }
];

// The anchor belongs to the next, more recent page and is excluded from events.
function valid(index, changes = {}) {
  const boundary = journal[index];
  const query = {
    taskId: "ef429fc2-1dc7-406d-9143-4e08519dbbb6", version: 2, status: "completed",
    before: boundary.version + "." + boundary.action
  };
  const events = journal.slice(0, index).map((event, i) => ({ ...event, ...changes[i] }));
  const anchor = { ...boundary, ...changes[index] };
  return validTaskHistory({ ...query, events, has_more: false }, query, { agent: "agent", anchor });
}

test("a revision can change instructions and deadlines, and equivalent UTC offsets agree at every boundary", () => {
  for (let i = 1; i < journal.length; i++) assert.equal(valid(i), true);
  assert.equal(valid(3, { 3: { version: 1 } }), false);
  assert.equal(valid(4, { 4: { action: "acknowledge", proof: "" } }), false);
});

test("all acknowledgements and the completion anchor belong to the assigned agent", () => {
  for (const index of [1, 3, 4]) {
    const wrongActor = { [index]: { actor_sub: "other-agent" } };
    assert.equal(valid(index, wrongActor), false);
    if (index < 4) assert.equal(valid(4, wrongActor), false);
  }
});

test("same-version fields must agree inside a page and across the exclusive boundary", () => {
  for (const change of [
    { title: "Autre porte" }, { instructions: "Autre consigne." },
    { due_at: "2027-04-01T21:30:00.123457Z" }, { due_at: "2027-04-01T17:30:00.123456-05:00" }
  ]) {
    assert.equal(valid(4, { 2: change }), false);
    assert.equal(valid(3, { 3: change }), false);
    assert.equal(valid(4, { 4: change }), false);
  }
});
