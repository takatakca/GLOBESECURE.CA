import test from "node:test";
import assert from "node:assert/strict";
import { readServiceCommand } from "../lib/service-command.mjs";
import { BodyInputError } from "../lib/read-json.mjs";
import { validateClientRequest, validateRequestDecision } from "../lib/client-requests.mjs";

const decision = { id: "123e4567-e89b-82d3-a456-426614174000", action: "acknowledge" };
const fields = { service: "alarmes", title: 'Visite : "Entrée A"',
  description: 'Vérifier la porte, puis noter : {"consent":false} et "title": "B".' };
const metadata = { title: "nested", items: [{ action: "close", consent: false }] };
function request(body, type = "application/json", method = "POST") {
  const route = method === "PATCH" ? "supervision" : "client";
  return new Request("https://fixture.invalid/api/" + route + "/requests",
    { method, body, headers: { "Content-Type": type } });
}
const reject = (input, status) => assert.rejects(() => readServiceCommand(input),
  error => error instanceof BodyInputError && error.status === status);

test("raw commands preserve strings and nested metadata until each domain validator selects its fields", async () => {
  const draft = { ...fields, consent: true, metadata, title: "  " + fields.title };
  const raw = await readServiceCommand(request(JSON.stringify(draft), 'Application/JSON; Charset="UTF-8"'));
  assert.deepEqual(raw, draft);
  assert.deepEqual(validateClientRequest(raw), fields);
  const edit = { ...decision, metadata, note: '  Texte : "action": "close" \\ fin  ' };
  const parsed = await readServiceCommand(request(JSON.stringify(edit), "application/json; charset=utf-8", "PATCH"));
  assert.deepEqual(parsed, edit);
  assert.deepEqual(validateRequestDecision(parsed),
    { ...decision, from: "submitted", status: "acknowledged", note: edit.note.trim() });
});

test("duplicate top-level fields are rejected by decoded name, including unknown fields", async () => {
  for (const body of [
    '{"consent":false,"consent":true}', '{"consent":true,"cons\\u0065nt":true}',
    '{"\\u0061ction":"close","action":"acknowledge"}', '{"id":"one","metadata":{"id":"two"},"id":"three"}',
    '{"metadata":[{"name":"one"}],"metad\\u0061ta":{}}', '{"note":"first","note":"last"}'
  ]) await reject(request(body), 400);
});

test("only single UTF-8 JSON objects are accepted", async () => {
  for (const type of ["text/plain", "application/json, application/json", "application/json; charset=latin1",
    'application/json; charset="utf-16"', "application/json; charset=utf-8; charset=utf-8"]) {
    await reject(request("{}", type), 415);
  }
  for (const body of ["[]", "null", '{"title":}', "{}{}"]) await reject(request(body), 400);
  const bytes = new TextEncoder().encode('{"title":"X"}');
  bytes[bytes.indexOf(88)] = 0xff;
  await reject(request(bytes), 400);
});

test("the byte ceiling includes multibyte characters and JSON whitespace", async () => {
  const json = JSON.stringify(fields);
  const exact = json + " ".repeat(12000 - new TextEncoder().encode(json).length);
  assert.deepEqual(await readServiceCommand(request(exact)), fields);
  await reject(request(exact + " "), 413);
});

test("decision notes may be omitted or trimmed but cannot be coerced or contain invalid database text", () => {
  assert.equal(validateRequestDecision(decision).note, "");
  for (const note of ["", " \t ", "  Vérifié 🕒\nLigne 2  ", " " + "é".repeat(500) + " "]) {
    assert.equal(validateRequestDecision({ ...decision, note }).note, note.trim());
  }
  for (const note of [null, {}, ["note"], 1, false, "a\0b", "\ud800", "b\udfff", "é".repeat(501)]) {
    assert.equal(validateRequestDecision({ ...decision, note }), null);
  }
});
