import test from "node:test";
import assert from "node:assert/strict";
import { parseReportArchive, readReportArchive } from "../lib/report-archive.mjs";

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
      assert.deepEqual(values, ["example", "Entrée", after, 101]);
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
