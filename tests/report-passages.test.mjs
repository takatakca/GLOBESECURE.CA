import test from "node:test";
import assert from "node:assert/strict";
import { passageIndex, reportPassages } from "../lib/report-passages.mjs";

test("French matches preserve accents, line breaks and the original UTF-16 offsets", () => {
  const body = "🔎 ÉTÉ\nE\u0301te\u0301 été ete";
  const expected = [{ start: 3, end: 6 }, { start: 7, end: 12 }, { start: 13, end: 16 }];
  for (const term of ["  été  ", "E\u0301TE\u0301"]) {
    const ranges = reportPassages(body, term);
    assert.deepEqual(ranges, expected);
    assert.deepEqual(ranges.map(({ start, end }) => body.slice(start, end)), ["ÉTÉ", "E\u0301te\u0301", "été"]);
  }
  assert.deepEqual(reportPassages(body, "ETE"), [{ start: 17, end: 20 }]);
  assert.deepEqual(reportPassages("Montréal", "Montreal"), []);
});

test("case conversion can expand a grapheme without moving later matches", () => {
  const body = "İci ici İCI i\u0307ci";
  assert.deepEqual(reportPassages(body, "i\u0307ci"), [
    { start: 0, end: 3 }, { start: 8, end: 11 }, { start: 12, end: 16 }
  ]);
  assert.deepEqual(reportPassages(body, "ici"), [{ start: 4, end: 7 }]);
  assert.deepEqual(reportPassages("İ", "i"), []);
});

test("symbols are literal and repeated matches are leftmost and nonoverlapping", () => {
  assert.deepEqual(reportPassages(".*[A]+? / .*[a]+?", ".*[a]+?"), [{ start: 0, end: 7 }, { start: 10, end: 17 }]);
  assert.deepEqual(reportPassages("100%_ 100xx", "%_"), [{ start: 3, end: 5 }]);
  assert.deepEqual(reportPassages("aAaAa", "aa"), [{ start: 0, end: 2 }, { start: 2, end: 4 }]);
});

test("no match can split a combining sequence, joined family or emoji modifier", () => {
  const family = "👨‍👩‍👧‍👦";
  const body = family + family + " 👍🏽";
  assert.deepEqual(reportPassages(body, family), [{ start: 0, end: 11 }, { start: 11, end: 22 }]);
  assert.deepEqual(reportPassages(body, "👍🏽"), [{ start: 23, end: 27 }]);
  for (const fragment of ["👨", "👩‍👧", "👦", "👍", "🏽"]) assert.deepEqual(reportPassages(body, fragment), []);
  assert.deepEqual(reportPassages("x\u0301 x", "x"), [{ start: 3, end: 4 }]);
  assert.deepEqual(reportPassages("x\u0301", "\u0301"), []);
});

test("empty and malformed inputs yield no passages", () => {
  for (const value of [null, undefined, 42, ["été"], {}, "", "  \t\n"]) {
    assert.deepEqual(reportPassages(value, "été"), []);
    assert.deepEqual(reportPassages("été", value), []);
  }
  for (const invalid of ["\u0000", "\ud800", "\udfff"]) {
    assert.deepEqual(reportPassages("été" + invalid, "été"), []);
    assert.deepEqual(reportPassages("été", invalid), []);
  }
});

test("forward and backward navigation starts at either end and wraps through one open document", () => {
  for (const [count, direction, sequence] of [
    [0, 1, [-1]], [0, -1, [-1]], [1, 1, [0, 0]], [1, -1, [0, 0]],
    [3, 1, [0, 1, 2, 0]], [3, -1, [2, 1, 0, 2]]
  ]) {
    let current = -1;
    for (const expected of sequence) {
      current = passageIndex(current, count, direction);
      assert.equal(current, expected);
    }
  }
  for (const bad of [[3, 3, 1], [-2, 1, -1], [0, 1, 2], [0, 2, "1"], [1, 2.5, 1], [NaN, 2, 1]]) {
    assert.equal(passageIndex(...bad), -1);
  }
});

test("the final character of a full-length publication stays reachable with mixed original encodings", () => {
  const body = "😃".repeat(4997) + "e\u0301É";
  const hits = reportPassages(body, "é");
  assert.equal(hits.length, 2);
  assert.deepEqual(hits.at(-1), { start: body.length - 1, end: body.length });
  for (const { start, end } of hits) {
    assert.equal(body.slice(0, start) + body.slice(start, end) + body.slice(end), body);
  }
});
