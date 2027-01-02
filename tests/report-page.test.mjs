import test from "node:test";
import assert from "node:assert/strict";
import { validReportPage } from "../lib/report-page.mjs";

const uuid = n => "a1b2c3d4-5678-4abc-9def-" + String(n).padStart(12, "0");
const report = {
  id: uuid(1), title: "Bilan de visite",
  body: "Premier passage à l’entrée.\n\nDeuxième passage à la sortie.",
  published_at: "2028-02-29T23:59:59.007Z"
};
const page = (reports, next_after = null) => ({ reports, next_after });
const full = Array.from({ length: 100 }, (_, i) => ({ ...report, id: uuid(100 - i) }));

test("only a full page may advance to its final report", () => {
  const last = full.at(-1).id;
  for (const data of [page([]), page([report]), page(full), page(full, last)]) {
    assert.equal(validReportPage(data, [null]), true);
  }
  for (const data of [
    page([...full, { ...report, id: uuid(101) }]), page([], last), page(full.slice(1), last),
    page(full, full[0].id), page(full, "bad"), page(full, [last]), page(full, "")
  ]) assert.equal(validReportPage(data, [null]), false);
});

test("repeated reports and any previously visited cursor invalidate the page", () => {
  const path = [null, uuid(300), uuid(200)];
  assert.equal(validReportPage(page(full, full.at(-1).id), path), true);
  for (const id of [report.id, report.id.toUpperCase(), ...path.slice(1), uuid(300).toUpperCase()]) {
    assert.equal(validReportPage(page([{ ...report, id }, report]), path), false);
  }
  for (const invalid of [null, [], [uuid(200)], [null, "bad"], [...path, uuid(200).toUpperCase()]]) {
    assert.equal(validReportPage(page([report]), invalid), false);
  }
  assert.equal(validReportPage(page(full, report.id), [...path, report.id]), false);
});

test("the envelope and each publication expose exactly the public fields", () => {
  for (const data of [null, [], {}, { reports: [] }, { next_after: null }, page(null),
    page({}), { ...page([]), tenant_id: "other" }]) {
    assert.equal(validReportPage(data, [null]), false);
  }
  for (const row of [null, [], { ...report, reviewer_sub: "internal" }, { ...report, incident_id: uuid(3) },
    { ...report, id: "bad" }, { ...report, id: [report.id] }, { ...report, id: uuid(2).replace("-9def-", "-0def-") },
    { ...report, title: [report.title] }, { ...report, body: [report.body] }]) {
    assert.equal(validReportPage(page([row]), [null]), false);
  }
  for (const key of Object.keys(report)) {
    const row = { ...report };
    delete row[key];
    assert.equal(validReportPage(page([row]), [null]), false, key);
  }
});

test("publication lengths count Unicode code points and preserve line breaks", () => {
  const draft = page([{ ...report }]);
  assert.equal(validReportPage(draft, [null]), true);
  assert.equal(draft.reports[0].body, report.body);
  for (const [key, min, max] of [["title", 5, 140], ["body", 40, 5000]]) {
    for (const invalid of ["\u0000", "\ud800"]) {
      assert.equal(validReportPage(page([{ ...report, [key]: report[key] + invalid }]), [null]), false);
    }
    for (const n of [min - 1, min, max, max + 1]) {
      const row = { ...report, [key]: "🌿".repeat(n) };
      assert.equal(validReportPage(page([row]), [null]), n >= min && n <= max, key + " " + n);
    }
  }
});

test("publication times must be real UTC instants with exactly three fractional digits", () => {
  for (const published_at of [
    null, 0, [report.published_at], "2027-02-29T00:00:00.000Z", "2028-02-29T24:00:00.000Z",
    "2028-02-29", "2028-02-29T23:59:59Z", "2028-02-29T23:59:59.007000Z",
    "2028-02-29T23:59:59.007+00:00", "2028-02-29T23:59:59.007"
  ]) assert.equal(validReportPage(page([{ ...report, published_at }]), [null]), false);
});
