import test from "node:test";
import assert from "node:assert/strict";
import { formatIncidentTime, matchesConfirmedIncident } from "../lib/incident-receipt.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const row = {
  id: "ccc00000-1111-8000-9000-111111111111",
  category: "safety",
  created_at: "2027-11-07T05:30:00.123Z",
  summary: "Une porte temporairement bloquée."
};
const receipt = { shiftId, id: row.id, category: row.category, created_at: row.created_at };

test("only the exact confirmed report in this shift is marked, even for identical texts and times", () => {
  assert.equal(matchesConfirmedIncident(receipt, shiftId, row), true);
  for (const changed of [
    { id: "ddd00000-1111-8000-9000-111111111111" }, { category: "other" },
    { created_at: "2027-11-07T05:30:00.124Z" }
  ]) assert.equal(matchesConfirmedIncident(receipt, shiftId, { ...row, ...changed }), false);
  assert.equal(matchesConfirmedIncident(receipt, "bbb00000-1111-4000-9000-111111111111", row), false);
  assert.equal(matchesConfirmedIncident(receipt, shiftId, null), false);
  for (const invalid of [null, { ...receipt, summary: row.summary }, { ...receipt, id: shiftId }]) {
    assert.equal(matchesConfirmedIncident(invalid, shiftId, row), false);
  }
});

test("Montréal's repeated hour has two distinct offsets and retains milliseconds", () => {
  const first = formatIncidentTime(row.created_at);
  const second = formatIncidentTime("2027-11-07T06:30:00.123Z");
  assert.match(first, /04:00/);
  assert.match(second, /05:00/);
  assert.equal(first.replace("04:00", "05:00"), second);
  assert.match(first, /01.*30.*00.*123/);
  for (const invalid of [null, "invalid", "2027-02-29T00:00:00.000Z"]) {
    assert.equal(formatIncidentTime(invalid), "Heure indisponible");
  }
});
