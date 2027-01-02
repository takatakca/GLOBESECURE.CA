import test from "node:test";
import assert from "node:assert/strict";
import { parseSiteTask } from "../lib/site-tasks.mjs";

const supervisor = "globesecure_supervisor";
const agent = "globesecure_agent";
const assignmentId = "123e4567-e89b-42d3-a456-426614174000";
const taskId = "123e4567-e89b-42d3-a456-426614174001";
const shiftId = "123e4567-e89b-42d3-a456-426614174002";
const content = { title: "Accès", instructions: "Vérifier la porte.", dueAt: "2028-02-29T10:00:00.000Z" };
const create = { action: "create", assignmentId, assignmentVersion: "0", ...content };
const revise = { action: "revise", taskId, version: 2, expectedStatus: "pending", ...content };
const acknowledge = { action: "acknowledge", taskId, version: 2, shiftId };
const complete = { action: "complete", taskId, version: 2, shiftId, proof: "Porte fermée." };

test("supervisors create and revise normalized instructions without changing the input", () => {
  assert.deepEqual(parseSiteTask(Object.freeze({
    ...create, title: "  Accès ", instructions: "  Vérifier la porte.\r\nFermer.  ", dueAt: "2028-02-29T10:00Z",
  }), supervisor), { ...create, instructions: "Vérifier la porte.\nFermer." });
  assert.deepEqual(parseSiteTask(revise, supervisor), revise);
});

test("only a revision can carry the observed reading state and it cannot set a new status", () => {
  const read = { ...revise, expectedStatus: "acknowledged" };
  assert.deepEqual(parseSiteTask(read, supervisor), read);
  for (const expectedStatus of [undefined, null, 1, false, ["pending"], "Pending", "acknowledged ", "completed"]) {
    assert.equal(parseSiteTask({ ...revise, expectedStatus }, supervisor), null);
  }
  for (const input of [create, acknowledge, complete]) {
    assert.equal(parseSiteTask({ ...input, expectedStatus: "pending" }, input === create ? supervisor : agent), null);
  }
  assert.equal(parseSiteTask({ ...read, status: "pending" }, supervisor), null);
});

test("only agents acknowledge or complete a task, with optional multiline proof on completion", () => {
  assert.deepEqual(parseSiteTask(acknowledge, agent), acknowledge);
  assert.deepEqual(parseSiteTask({ ...acknowledge, action: "complete" }, agent), { ...complete, proof: "" });
  assert.deepEqual(parseSiteTask({ ...complete, proof: "  Vérifié.\r\nFermé. " }, agent),
    { ...complete, proof: "Vérifié.\nFermé." });
  for (const proof of [null, false, 1, [], {}, "x".repeat(501), "texte\t", "\0"]) {
    assert.equal(parseSiteTask({ ...complete, proof }, agent), null);
  }
  const proof = "é".repeat(500);
  assert.equal(parseSiteTask({ ...complete, proof }, agent)?.proof, proof);
});

test("each action requires its exact role and fields, including all required keys", () => {
  for (const [input, role] of [[create, supervisor], [revise, supervisor], [acknowledge, agent], [complete, agent]]) {
    for (const other of [agent, supervisor, "globesecure_admin", "globesecure_client", [role], undefined]) {
      if (other !== role) assert.equal(parseSiteTask(input, other), null);
    }
    for (const key of Object.keys(input).filter(key => key !== "proof")) {
      const partial = { ...input };
      delete partial[key];
      assert.equal(parseSiteTask(partial, role), null);
    }
    for (const key of ["tenant_id", "agentSub", "role", "siteId", "status", "completedAt", "__proto__"]) {
      assert.equal(parseSiteTask({ ...input, [key]: "ignored" }, role), null);
    }
    for (const value of [null, [], "create", 42, Object.create(input), { ...input, action: "delete" }]) {
      assert.equal(parseSiteTask(value, role), null);
    }
  }
  assert.equal(parseSiteTask({ ...create, taskId }, supervisor), null);
  assert.equal(parseSiteTask({ ...revise, assignmentId }, supervisor), null);
  assert.equal(parseSiteTask({ ...acknowledge, proof: "ok" }, agent), null);
  assert.equal(parseSiteTask({ ...complete, title: "Edited" }, agent), null);
});

test("only agent progress requires the exact shift UUID and rejects identity overrides", () => {
  for (const command of [acknowledge, complete]) {
    for (const id of [undefined, "", null, 0, true, [shiftId], { id: shiftId }, shiftId + " ",
      "00000000-0000-0000-0000-000000000000"]) {
      assert.equal(parseSiteTask({ ...command, shiftId: id }, agent), null);
    }
    assert.equal(parseSiteTask({ ...command, shift_id: shiftId }, agent), null);
    assert.equal(parseSiteTask({ ...command, actorSub: "other" }, agent), null);
    assert.equal(parseSiteTask(command, agent).shiftId, shiftId);
  }
  for (const command of [create, revise]) {
    assert.equal(parseSiteTask({ ...command, shiftId }, supervisor), null);
  }
});

test("creation alone requires the assignment revision as a canonical decimal string", () => {
  for (const assignmentVersion of ["0", "1", "9223372036854775807"]) {
    const input = { ...create, assignmentVersion };
    assert.deepEqual(parseSiteTask(input, supervisor), input);
  }
  for (const assignmentVersion of [null, 0, 1, [], "00", "01", "-1", "+1", "1.5", " 1", "", "1".repeat(20)]) {
    assert.equal(parseSiteTask({ ...create, assignmentVersion }, supervisor), null);
  }
  assert.equal(parseSiteTask({ ...revise, assignmentVersion: "1" }, supervisor), null);
  assert.equal(parseSiteTask({ ...complete, assignmentVersion: "1" }, agent), null);
});

test("assignment and task UUIDs are strict and task versions are positive safe integers", () => {
  for (const id of ["", [taskId], null, "bad-id", "00000000-0000-0000-0000-000000000000", " " + taskId]) {
    assert.equal(parseSiteTask({ ...create, assignmentId: id }, supervisor), null);
    assert.equal(parseSiteTask({ ...revise, taskId: id }, supervisor), null);
    assert.equal(parseSiteTask({ ...acknowledge, taskId: id }, agent), null);
  }
  for (const version of [null, 0, -1, 1.5, "2", true, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(parseSiteTask({ ...revise, version }, supervisor), null);
    assert.equal(parseSiteTask({ ...complete, version }, agent), null);
    assert.equal(parseSiteTask({ ...acknowledge, version }, agent), null);
  }
});

test("text bounds apply after trimming and control characters cannot hide in whitespace", () => {
  for (const [title, instructions] of [["abc", "12345"], ["A".repeat(140), "B".repeat(2000)]]) {
    const input = { ...revise, title, instructions };
    assert.deepEqual(parseSiteTask(input, supervisor), input);
  }
  for (const title of ["  ab ", "a".repeat(141), "\nTitle", "a\u2028bc", "abc\u007f", ["abc"]]) {
    assert.equal(parseSiteTask({ ...create, title }, supervisor), null);
  }
  for (const instructions of ["  abcd  ", "a".repeat(2001), "\u0085Notes", "Check\0", "Hello\r", false]) {
    assert.equal(parseSiteTask({ ...revise, instructions }, supervisor), null);
  }
});

test("deadlines must be real UTC dates, independent of the machine clock", () => {
  assert.equal(parseSiteTask({ ...create, dueAt: "2000-02-29T00:00:00.5Z" }, supervisor)?.dueAt,
    "2000-02-29T00:00:00.500Z");
  for (const dueAt of [
    "2026-02-29T10:00:00Z", "2028-04-31T10:00Z", "2028-01-01T24:00:00Z",
    "2028-01-01T10:60Z", "2028-01-01T10:00:60Z", "2028-01-01T10:00:00.1234Z",
    "2028-01-01", "2028-01-01T10:00:00", "2028-01-01T10:00:00+00:00", null, [content.dueAt],
  ]) assert.equal(parseSiteTask({ ...revise, dueAt }, supervisor), null);
});
