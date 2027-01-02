import test from "node:test";
import assert from "node:assert/strict";
import { incidentSummary, validIncident } from "../lib/incidents.mjs";
import { validReceiptItem } from "../lib/incident-receipt.mjs";
import { readJsonBody } from "../lib/read-json.mjs";

const category = "access";
const item = { id: "ccc00000-1111-8000-9000-111111111111", created_at: "2028-02-29T10:00:00.123Z", category };

test("the database minimum uses code points while the existing form ceiling still uses UTF-16 units", () => {
  const nineteen = "🔑".repeat(19);
  const twenty = nineteen + "é";
  assert.equal(incidentSummary(" " + nineteen + "\n").count, 19);
  assert.equal(validIncident({ category, summary: nineteen }), null);
  assert.deepEqual(validIncident({ category, summary: " " + twenty + "\t" }), { category, summary: twenty });
  assert.equal(validReceiptItem({ ...item, summary: twenty }, true), true);
  const limit = "🔑".repeat(2000);
  assert.equal(validIncident({ category, summary: limit }).summary, limit);
  assert.equal(validIncident({ category, summary: limit + "a" }), null);
  // Preserve the source exactly, including combining characters.
  const decomposed = "e\u0301".repeat(10);
  assert.equal(validIncident({ category, summary: decomposed }).summary, decomposed);
});

test("escaped NUL and isolated surrogates survive JSON parsing but cannot reach storage or match a receipt", async () => {
  for (const character of ["\u0000", "\ud83d", "\udd11", "\udd11\ud83d"]) {
    const summary = "La porte était fermée " + character + " au passage.";
    const raw = await readJsonBody(new Request("https://example.invalid/", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, summary })
    }));
    assert.equal(raw.summary, summary);
    assert.equal(incidentSummary(summary).error, "encoding");
    assert.equal(validIncident(raw), null);
    assert.equal(validReceiptItem({ ...item, summary }, true), false);
  }
});
