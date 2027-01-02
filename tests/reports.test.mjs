import test from "node:test";
import assert from "node:assert/strict";
import { encodedPublication, reportFieldError, reportPreview, reportSize, reviewedPayload, validPublication } from "../lib/reports.mjs";
const report = { incidentId: "123e4567-e89b-42d3-a456-426614174000", title: "Rapport du 14 octobre", body: "Compte rendu revu sans données personnelles et validé pour la publication.", reviewed: true };
test("allows only explicitly reviewed tenant report payload", () => assert.equal(validPublication(report)?.title, report.title));
test("requires reviewed flag", () => assert.equal(validPublication({ ...report, reviewed: false }), null));
test("rejects invalid incident identifier", () => assert.equal(validPublication({ ...report, incidentId: "not-a-uuid" }), null));
test("rejects too-short report", () => assert.equal(validPublication({ ...report, body: "Court" }), null));

const draft = { incidentId: report.incidentId, title: "  " + report.title, body: report.body + "  " };
const incident = { id: draft.incidentId, summary: "Internal log", agent_sub: "internal-id" };
const other = { id: "453e4567-e89b-42d3-a456-426614174111" };

test("report minima count Unicode code points after trimming but the upper limits remain unchanged", () => {
  for (const [field, minimum, maximum] of [["title", 5, 140], ["body", 40, 5000]]) {
    const short = "🌿".repeat(minimum - 1);
    assert.ok(short.length >= minimum);
    assert.ok(reportFieldError(field, "  " + short + "  "));
    assert.equal(validPublication({ ...report, [field]: short }), null);
    const enough = short + "É";
    assert.equal(reportFieldError(field, enough), "");
    assert.equal(validPublication({ ...report, [field]: "  " + enough + " " })[field], enough);
    const limit = "🌿".repeat(maximum / 2);
    assert.equal(reportFieldError(field, limit), "");
    assert.ok(reportFieldError(field, limit + "A"));
  }
});

test("an unsupported character must be corrected before preview, review or serialization", () => {
  for (const field of ["title", "body"]) {
    for (const character of ["\u0000", "\udfff", "\ud800"]) {
      const input = { ...report, [field]: report[field] + character };
      assert.ok(reportFieldError(field, input[field]));
      assert.equal(reportPreview(input, [incident]), null);
      assert.equal(reviewedPayload(input, input, [incident]), null);
      assert.equal(encodedPublication(input), null);
      assert.equal(validPublication(input), null);
    }
  }
  const original = "De\u0301tails du passage 🌿";
  assert.equal(validPublication({ ...report, title: original }).title, original);
});

test("the size estimate is exactly the normalized client payload, without granting review", () => {
  const text = { ...draft, title: "  Sécurité et accès  ", body: '  中文 🛠️ "entrée"\n'.repeat(15), note: "x".repeat(15000) };
  const estimate = reportSize(text);
  assert.equal(estimate.limit, 12000);
  assert.equal(estimate.excess, 0);
  assert.equal(encodedPublication(text), null);
  assert.equal(reviewedPayload(text, null, [incident]), null);
  const payload = reviewedPayload(text, text, [incident]);
  const encoded = encodedPublication(payload);
  assert.equal(encoded.body, JSON.stringify(payload));
  assert.equal(estimate.bytes, Buffer.byteLength(encoded.body, "utf8"));
  assert.equal(estimate.bytes, encoded.bytes);
  assert.equal(reportSize({ ...text, title: " " }), null);
});

test("the review cannot be approved until the draft fits the existing byte limit", () => {
  const large = { ...draft, body: "東".repeat(4000) };
  assert.ok(reportPreview(large, [incident]));
  assert.ok(reportSize(large).excess > 0);
  assert.equal(reviewedPayload(large, large, [incident]), null);
  const shorter = { ...large, body: large.body.slice(0, 3000) };
  assert.equal(reportSize(shorter).excess, 0);
  assert.equal(reviewedPayload(shorter, large, [incident]), null);
  assert.ok(reviewedPayload(shorter, shorter, [incident]));
});

test("structured values cannot masquerade as an incident UUID", () => {
  for (const incidentId of [[draft.incidentId], { id: draft.incidentId }, null, 0]) {
    assert.equal(validPublication({ ...report, incidentId }), null);
  }
});

test("preview and wire payload exclude internal data and use exactly the trimmed text", () => {
  const extra = { ...draft, ...incident, position: { latitude: 1 }, notes: "Internal" };
  assert.deepEqual(reportPreview(extra, [incident]), { title: report.title, body: report.body });
  assert.deepEqual(reviewedPayload(extra, draft, [other, incident]), report);
  assert.deepEqual(validPublication(report), { incidentId: draft.incidentId, ...reportPreview(extra, [incident]) });
});

test("a refresh cannot substitute a new incident or approve an unreviewed draft", () => {
  assert.equal(reviewedPayload(draft, null, [incident]), null);
  for (const incidents of [[], null, [other]]) {
    assert.equal(reportPreview(draft, incidents), null);
    assert.equal(reviewedPayload(draft, draft, incidents), null);
  }
  assert.deepEqual(reviewedPayload(draft, draft, [other, incident]), report);
});

test("every edit requires a new explicit review, including a changed incident", () => {
  for (const change of [{ incidentId: other.id }, { title: draft.title + "!" },
    { body: draft.body.trim() }, { body: " ".repeat(40) }]) {
    assert.equal(reviewedPayload({ ...draft, ...change }, draft, [incident, other]), null);
  }
  assert.equal(reportPreview({ ...draft, title: "     " }, [incident]), null);
});
