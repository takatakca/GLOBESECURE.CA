import test from "node:test";
import assert from "node:assert/strict";
import { readApprovalRequest } from "../lib/approval-request.mjs";
import { BodyInputError } from "../lib/read-json.mjs";

const command = { shiftId: "123e4567-e89b-42d3-a456-426614174000", action: "approve", expectedVersion: "0" };
const raw = JSON.stringify(command);
const request = (body, type = "application/json") =>
  new Request("https://fixture.invalid/api/supervision/timesheets/approval", {
    method: "POST", headers: { "Content-Type": type }, body
  });
const reject = (input, status = 400) => assert.rejects(
  () => readApprovalRequest(input), error => error instanceof BodyInputError && error.status === status
);

test("the action determines status and field-like text inside a trimmed note remains data", async () => {
  assert.deepEqual(await readApprovalRequest(request(raw)), { ...command, note: "", status: "approved" });
  const note = 'Révision 🕒\n{"action":"approve","note":"A, B"} \\ "expectedVersion":"0"';
  const revoke = { ...command, action: "revoke", expectedVersion: "9007199254740993" };
  const body = JSON.stringify({ ...revoke, note: " \t" + note + "\n " });
  assert.deepEqual(await readApprovalRequest(request(body, 'Application/JSON; Charset="UTF-8"')),
    { ...revoke, note, status: "revoked" });
});

test("only a complete decision with known fields and valid string values is accepted", async () => {
  for (const key of Object.keys(command)) {
    const partial = { ...command };
    delete partial[key];
    await reject(request(JSON.stringify(partial)));
  }
  for (const change of [
    { action: "approved" }, { shiftId: "invalid" }, { shiftId: [command.shiftId] },
    { expectedVersion: 0 }, { expectedVersion: "00" }, { expectedVersion: "9223372036854775808" },
    { status: "approved" }, { reviewer_sub: "unexpected" }
  ]) await reject(request(JSON.stringify({ ...command, ...change })));
  for (const body of ["null", "[]", raw.slice(0, -1)]) await reject(request(body));
});

test("duplicate top-level keys are rejected even when escaped, identical or overwritten by valid fields", async () => {
  for (const field of [
    '"action":"revoke"', '"act\\u0069on":"approve"', '"shiftId":"' + command.shiftId + '"',
    '"expected\\u0056ersion":"1"', '"note":"first","n\\u006fte":"last"'
  ]) await reject(request("{" + field + "," + raw.slice(1)));
});

test("notes are bounded after trimming and must be PostgreSQL-safe strings", async () => {
  const withNote = note => request(JSON.stringify({ ...command, note }));
  const limit = "é".repeat(500);
  assert.deepEqual(await readApprovalRequest(withNote("  " + limit + "  ")),
    { ...command, status: "approved", note: limit });
  for (const invalid of [null, 0, false, {}, ["text"], "a\0b", "\ud800x", "x\udfff", " " + limit + "x "]) {
    await reject(withNote(invalid));
  }
});

test("ambiguous JSON or non-UTF-8 content types are unsupported", async () => {
  for (const type of ["text/plain", "application/json, application/json", "application/json; charset=latin1",
    'application/json; charset="utf-16"', "application/json; charset=utf-8; charset=utf-8",
    "application/json; charset=utf-8, text/plain"]) await reject(request(raw, type), 415);
});

test("the request limit counts UTF-8 bytes including JSON whitespace", async () => {
  const body = JSON.stringify({ ...command, note: "été" });
  const exact = body + " ".repeat(12000 - new TextEncoder().encode(body).length);
  assert.deepEqual(await readApprovalRequest(request(exact)), { ...command, note: "été", status: "approved" });
  await reject(request(exact + " "), 413);
});
