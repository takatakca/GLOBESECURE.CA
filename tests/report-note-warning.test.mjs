import test from "node:test";
import assert from "node:assert/strict";
import { copiedNoteFields, encodedPublication, reportPreview, reviewedPayload } from "../lib/reports.mjs";

const id = "123e4567-e89b-42d3-a456-426614174000";
const incident = Object.freeze({ id, summary: "  Entrée du\tbâtiment\nvérifiée  " });
const copy = "ENTRE\u0301E  DU BÂTIMENT\u00a0VÉRIFIÉE";
const draft = {
  incidentId: id, title: "Compte rendu de la visite",
  body: "La visite du soir est terminée et le suivi est prévu demain."
};

test("a complete normalized note flags only the fields containing it, once each", () => {
  const title = "Visite — " + copy;
  const body = copy + ". " + draft.body + " " + copy;
  assert.deepEqual(copiedNoteFields(draft, incident), []);
  assert.deepEqual(copiedNoteFields({ ...draft, title }, incident), ["title"]);
  assert.deepEqual(copiedNoteFields({ ...draft, body }, incident), ["body"]);
  assert.deepEqual(copiedNoteFields({ ...draft, title, body }, incident), ["title", "body"]);
  for (const fragment of ["Entrée du bâtiment vérifi", "Entree du bâtiment vérifiée", "Entrée du bâtiment non vérifiée"]) {
    assert.deepEqual(copiedNoteFields({ ...draft, title: fragment, body: fragment }, incident), []);
  }
});

test("the summary needs twenty trimmed code points even when each takes two UTF-16 units", () => {
  const text = "🌿".repeat(20);
  const input = { ...draft, body: text + draft.body };
  for (const summary of [undefined, null, "", "  \t", "  " + text.slice(2) + "  "]) {
    assert.deepEqual(copiedNoteFields(input, { id, summary }), []);
  }
  assert.deepEqual(copiedNoteFields(input, { id, summary: "  " + text + "  " }), ["body"]);
});

test("only the exact selected incident UUID enables a warning", () => {
  const input = { ...draft, title: copy };
  for (const other of [null, { ...incident, id: id.toUpperCase() },
    { ...incident, id: "123e4567-e89b-42d3-a456-426614174001" }]) {
    assert.deepEqual(copiedNoteFields(input, other), []);
  }
  for (const invalid of [undefined, null, "invalid", [id]]) {
    assert.deepEqual(copiedNoteFields({ ...input, incidentId: invalid }, { ...incident, id: invalid }), []);
  }
});

test("the warning leaves preview text, approval requirements and publication data unchanged", () => {
  const input = Object.freeze({ ...draft, body: "  " + draft.body + "\n" + copy + "  " });
  const preview = { title: draft.title, body: input.body.trim() };
  const expected = { incidentId: id, ...preview, reviewed: true };
  assert.deepEqual(copiedNoteFields(input, incident), ["body"]);
  assert.deepEqual(reportPreview(input, [incident]), preview);
  assert.equal(reviewedPayload(input, null, [incident]), null);
  assert.equal(reviewedPayload(input, draft, [incident]), null);
  const payload = reviewedPayload(input, { ...input }, [incident]);
  assert.deepEqual(payload, expected);
  assert.deepEqual(JSON.parse(encodedPublication(payload).body), expected);
});
