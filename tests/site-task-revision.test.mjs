import test from "node:test";
import assert from "node:assert/strict";
import { taskRevision } from "../lib/site-task-history.mjs";

const created = Object.freeze({
  version: 1, action: "create", actor_sub: "supervisor-a", proof: "",
  title: "Entrée du site", instructions: "Vérifier la porte.",
  due_at: "2027-04-01T20:00:00.123450Z", created_at: "2027-04-01T10:00:00.000Z"
});
const revised = Object.freeze({
  ...created, version: 2, action: "revise", actor_sub: "supervisor-b",
  title: "Sortie du site", instructions: "Vérifier la barrière.",
  due_at: "2027-04-01T20:30:00.123450Z", created_at: "2027-04-01T11:00:00.000Z"
});

test("a revision lists only changed task fields in display order after creation or acknowledgement", () => {
  const acknowledged = { ...created, action: "acknowledge", actor_sub: "agent" };
  for (const previous of [created, acknowledged]) {
    assert.deepEqual(taskRevision(previous, revised), {
      from: 1, to: 2, changes: [
        { field: "title", before: created.title, after: revised.title },
        { field: "instructions", before: created.instructions, after: revised.instructions },
        { field: "due_at", before: created.due_at, after: revised.due_at }
      ]
    });
  }
});

test("successive revisions omit unchanged fields and keep instruction line breaks", () => {
  const instructions = "Vérifier la barrière.\nConsigner le résultat.";
  const next = { ...revised, version: 3, instructions, created_at: "2027-04-01T12:00:00.000Z" };
  assert.deepEqual(taskRevision(revised, next), {
    from: 2, to: 3, changes: [{ field: "instructions", before: revised.instructions, after: instructions }]
  });
});

test("equivalent offsets and fractional precision agree, but a one-microsecond change is visible", () => {
  const same = { ...revised, title: created.title, instructions: created.instructions,
    due_at: "2027-04-01T16:00:00.12345-04:00" };
  assert.deepEqual(taskRevision(created, same), { from: 1, to: 2, changes: [] });
  const later = { ...same, due_at: "2027-04-01T16:00:00.123451-04:00" };
  assert.deepEqual(taskRevision(created, later), {
    from: 1, to: 2, changes: [{ field: "due_at", before: created.due_at, after: later.due_at }]
  });
});

test("a comparison requires two valid adjacent events ending in a revision", () => {
  for (const [previous, next] of [
    [null, revised], [created, undefined], [created, { ...revised, version: 3 }],
    [revised, revised], [revised, created],
    [{ ...created, action: "complete", proof: "Private fixture" }, revised],
    [created, { ...revised, action: "acknowledge" }],
    [created, { ...revised, action: "complete" }]
  ]) assert.equal(taskRevision(previous, next), null);
  for (const invalid of [
    { actor_sub: "" }, { proof: "Private fixture" }, { title: null }, { instructions: " " },
    { created_at: "invalid" }, { due_at: "2027-02-29T00:00:00Z" }, { internal_id: "private" }
  ]) {
    assert.equal(taskRevision({ ...created, ...invalid }, revised), null);
    assert.equal(taskRevision(created, { ...revised, ...invalid }), null);
  }
});
