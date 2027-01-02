import test from "node:test";
import assert from "node:assert/strict";
import { loadReportPage } from "../lib/load-report-page.mjs";

const first = { term: "", from: "", to: "", path: [null] };
const cursor = "75478baa-27ed-4c34-82b3-0ed1a20bfe3c";
const row = (n, published_at, title = "Bilan de visite") => ({
  id: "e70a99da-ca12-441c-a73e-" + String(n).padStart(12, "0"), title, published_at
});

async function check(query, reports, accepted = true) {
  const page = { reports, next_after: null };
  const mode = query.from ? (query.term ? "title+period" : "period") : (query.term ? "title" : "none");
  const urls = [];
  const result = await loadReportPage(query, new AbortController().signal, url => {
    urls.push(url);
    return Response.json(page, { headers: { "X-Report-Filters": mode } });
  });
  const after = query.path.at(-1);
  assert.deepEqual(urls, ["/api/client/reports/index" + (after ? "?after=" + after : "")]);
  if (accepted) assert.deepEqual(result, { page });
  else assert.deepEqual(Object.keys(result), ["error"]);
}

test("every title must contain the literal NFC search after locale-independent lowercasing", async () => {
  const at = "2025-03-09T11:00:00.000Z";
  const query = { term: "CAFÉ 10%_i", from: "2025-03-09", to: "2025-03-10", path: [null, cursor] };
  const match = row(1, at, "Bilan Cafe\u0301 10%_I du matin");
  await check(query, [match]);
  for (const title of ["Bilan Cafe 10%_I", "Bilan Café 10X_I", "Bilan Café 10%XI", "Bilan Café 10%_ı"]) {
    await check(query, [match, row(2, at, title)], false);
  }
  await check({ ...first, term: "i\u0307le" }, [row(1, at, "Visite İLE")]);
  const maximum = "\u{10400}".repeat(140);
  await check({ ...first, term: maximum }, [row(1, at, maximum.toLowerCase())]);
});

test("Montréal's 23-hour and 25-hour days include midnight and exclude the next midnight", async () => {
  for (const [day, start, end] of [
    ["2025-03-09", "2025-03-09T05:00:00.000Z", "2025-03-10T04:00:00.000Z"],
    ["2025-11-02", "2025-11-02T04:00:00.000Z", "2025-11-03T05:00:00.000Z"]
  ]) {
    const query = { ...first, from: day, to: day };
    const previous = iso => new Date(Date.parse(iso) - 1).toISOString();
    const inside = [row(1, previous(end)), row(2, start)];
    await check(query, inside);
    await check(query, [row(3, end), ...inside], false);
    await check(query, [...inside, row(3, previous(start))], false);
    await check({ ...query, term: "visite" }, [row(3, end)], false);
  }
});

test("a newer publication cannot follow an older one, but equal milliseconds allow either ID order", async () => {
  const time = "2025-11-02T06:30:00.000Z";
  const a = row(1, time), b = row(2, time), older = row(3, "2025-11-02T05:30:00.000Z");
  await check(first, [a, b, older]);
  await check(first, [b, a, older]);
  await check(first, [a, older, b], false);
  await check(first, [{ ...a, body: "Unexpected full document in the metadata index." }], false);
});

test("noncanonical search terms, dates and cursor paths fail before any request", async () => {
  const day = "2025-03-09";
  for (const invalid of [
    ...[null, " ", " Bilan", "Bilan ", "Cafe\u0301", "a\nb", "a\u2028b", "\ud800", "x".repeat(141)].map(term => ({ term })),
    { from: day }, { to: day }, { from: "2025-02-29", to: day }, { from: day, to: "2025-03-08" },
    ...[null, [], [cursor], [null, null], [null, "bad", cursor], [null, cursor, cursor.toUpperCase()]].map(path => ({ path }))
  ]) {
    let calls = 0;
    const result = await loadReportPage({ ...first, ...invalid }, new AbortController().signal, () => { calls++; });
    assert.equal(calls, 0);
    assert.deepEqual(Object.keys(result), ["error"]);
  }
});
