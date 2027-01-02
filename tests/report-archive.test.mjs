import test from "node:test";
import assert from "node:assert/strict";
import { parseReportArchive, readReportArchive } from "../lib/report-archive.mjs";
import { reportFilterMode } from "../lib/report-period.mjs";

const after = "75478baa-27ed-4c34-82b3-0ed1a20bfe3c";
const parse = (query, header = null) => parseReportArchive(new URLSearchParams(query), header);

test("only one optional report cursor belongs in the URL", () => {
  assert.deepEqual(parse(""), { after: null, title: null });
  assert.deepEqual(parse({after}), { after, title: null });
  for (const value of ["after", "after=bad", "tenant_id=x", "q=title", "limit=500",
    "after=" + after + "&%61fter=" + after]) {
    assert.equal(parse(value), null);
  }
});

test("title search decodes once, normalizes French text and preserves literal punctuation", () => {
  const title = "Bilan, 100%_ + #1 : %20";
  assert.deepEqual(parse("", encodeURIComponent(title)), { after: null, title });
  assert.deepEqual(parse({after}, encodeURIComponent("  E\u0301quipe  ")), { after, title: "Équipe" });
  const unicode = "🌿".repeat(140);
  assert.deepEqual(parse("", encodeURIComponent(unicode)), { after: null, title: unicode });
});

test("invalid filters do not silently return all reports", () => {
  for (const header of ["", "%20", "%0A", "X%00Y", "%E2%80%A8", "%ED%A0%80",
    "alpha, beta", "a%2", "%FF", encodeURIComponent("é".repeat(141)), "x".repeat(1681)]) {
    assert.equal(parse("", header), null, header);
  }
});

test("a page boundary must exist inside the same search and organization", async () => {
  const cursor = { after, title: "Entrée" };
  async function page(rows) {
    const db = { async query(_sql, values) {
      assert.deepEqual(values, ["example", "Entrée", after, 101, null, null]);
      return { rows };
    }};
    return readReportArchive(db, "example", cursor);
  }
  assert.equal(await page([]), null);
  assert.deepEqual(await page([{ id: null }]), { reports: [], next_after: null });
  const items = Array.from({length: 101}, (_, index) => ({id: String(index)}));
  const reports = items.slice(0,100);
  assert.deepEqual(await page(reports), { reports, next_after: null });
  assert.deepEqual(await page(items), { reports, next_after: "99" });
});

test("calendar filters require two real ordered days and stay out of the URL", async () => {
  const from = "2028-02-29", to = "2028-03-12";
  const cursor = new URLSearchParams({ after });
  assert.deepEqual(parseReportArchive(cursor, null, from, from), { after, title: null, from, to: from });
  const selected = parseReportArchive(cursor, encodeURIComponent("Équipe"), from, to);
  assert.deepEqual(selected, { after, title: "Équipe", from, to });
  for (const [first, last] of [[null, to], [from, null], ["", ""], [to, from], ["2027-02-29", to],
    ["2027-02-31", to], ["0000-01-01", to], ["2027-1-01", to], [from, to + ", " + to]]) {
    assert.equal(parseReportArchive(cursor, "x", first, last), null);
  }
  assert.equal(parse({ from, to }), null);
  const db = { async query(_sql, values) {
    assert.deepEqual(values, ["example", "Équipe", after, 101, from, to]);
    return { rows: [{ id: null }] };
  }};
  assert.deepEqual(await readReportArchive(db, "example", selected), { reports: [], next_after: null });
  assert.equal(await readReportArchive(db, "example", { ...selected, to: null }), null);
});

test("filter acknowledgments identify stripped headers without repeating their contents", () => {
  const title = "Équipe", day = "2027-01-01";
  assert.equal(reportFilterMode(null, null), "none");
  assert.equal(reportFilterMode(title, null), "title");
  assert.equal(reportFilterMode(null, day), "period");
  assert.equal(reportFilterMode(title, day), "title+period");
});
