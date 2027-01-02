import test from "node:test";
import assert from "node:assert/strict";
import { estimateForRequest } from "../lib/coverage-brief.mjs";
import { coverageHours, estimateSchedule } from "../lib/coverage-estimate.mjs";
import { coverageCopy } from "../lib/coverage-copy.mjs";
import { validateContact } from "../lib/contact.mjs";
import { quoteDraft } from "../lib/quote-draft.mjs";
import { quotePlan } from "../lib/quote-plan.mjs";
import { catalog } from "../lib/service-catalog.mjs";

const languages = ["fr", "en", "es"];
const example = { periods: "3", people: "2", minimum: "4" };
const range = { periods: " 000005 ", people: "000007", minimum: "1,25", maximum: "2.50" };

function checkBrief(rows) {
  const estimate = estimateSchedule(rows);
  const french = estimateForRequest(rows, "fr").brief.french;
  assert.ok(french.length < 1500);
  for (const lang of languages) {
    const { brief, ...totals } = estimateForRequest(rows, lang);
    assert.deepEqual(totals, estimate);
    assert.deepEqual(Object.keys(brief).sort(), ["french", "local"]);
    assert.equal(brief.french, french);
    assert.equal(brief.local === french, lang === "fr");
    const lines = brief.local.split(/\r?\n/);
    assert.equal(lines.length, rows.length + 2);
    assert.ok(lines.every(line => line.trim()));
    for (const [i, subtotal] of estimate.rows.entries()) {
      assert.ok(lines[i + 1].includes(coverageHours(subtotal, lang)));
    }
    assert.ok(lines.at(-1).endsWith(coverageHours(estimate, lang)));
  }
}

test("the calculator example and mixed schedule keep the original hours and normalized counts", () => {
  checkBrief([example]);
  assert.equal(estimateForRequest([example], "en").minMinutes, 24 * 60);
  const rows = [example, range];
  checkBrief(rows);
  for (const lang of languages) {
    const [, fixed, variable] = estimateForRequest(rows, lang).brief.local.split(/\r?\n/);
    assert.match(fixed, /\b3\b.*\b2\b.*\b4\b/);
    assert.match(variable, /\b5\b.*\b7\b/);
    assert.doesNotMatch(variable, /000005|000007/);
    assert.ok(variable.includes(coverageHours({ minMinutes: 75, maxMinutes: 150 }, lang)));
  }
});

test("one to six full-size schedules fit the French request and keep localized subtotals", () => {
  const largest = Object.freeze({ periods: "999999", people: "999999", minimum: "23.75", maximum: "24" });
  for (let n = 1; n <= 6; n++) checkBrief(Object.freeze(Array(n).fill(largest)));
});

test("the Montréal guide example keeps the extra two-hour post separate", () => {
  const posts = [{ ...example, periods: "1" }, { periods: "1", people: "1", minimum: "2" }];
  checkBrief(posts);
  const { french } = estimateForRequest(posts, "es").brief;
  assert.match(french.split("\n")[2], /1 période × 1 personne/);
  assert.ok(french.endsWith("10 h"));
});

test("additional inputs cannot inject contact data, links or lines into either brief", () => {
  const extra = { name: "Fixture", comment: "\nhttps://example.invalid/", email: "test@example.invalid" };
  for (const lang of languages) {
    assert.deepEqual(estimateForRequest([{ ...range, ...extra }], lang), estimateForRequest([range], lang));
  }
});

test("each full service draft can be combined manually with six schedules and still requires consent", () => {
  const schedules = Array(6).fill({ periods: "999999", people: "999999", minimum: "23.75", maximum: "24" });
  for (const lang of languages) {
    const { brief } = estimateForRequest(schedules, lang);
    const copy = coverageCopy[lang];
    for (const key of ["brief", "instructions", "select", "selected"]) assert.ok(copy[key].trim());
    if (lang !== "fr") assert.ok(copy.meaning.trim());
    for (const { key } of catalog(lang)) {
      const plan = quotePlan(lang, key);
      const draft = quoteDraft(plan, plan.topics.map((_, index) => index));
      const message = draft.french + "\n\n" + brief.french;
      const fields = { service: key, name: "Exemple", email: "demo@example.invalid", message };
      assert.equal(validateContact(fields).ok, false);
      const accepted = validateContact({ ...fields, consent: true });
      assert.equal(accepted.ok, true);
      assert.equal(accepted.data.message, message);
    }
  }
});

test("invalid schedules preserve the first error or null without a partial brief", () => {
  for (const rows of [
    null, [], [example, null], Array(7).fill(example),
    [example, { ...range, people: "0" }, { ...example, minimum: "25" }],
    [{ ...example, minimum: "1.1" }], [example, { ...range, maximum: "1" }]
  ]) {
    for (const lang of languages) assert.deepEqual(estimateForRequest(rows, lang), estimateSchedule(rows));
  }
  for (const lang of ["", "EN", "fr-CA", "it", "__proto__", ["es"], null, undefined]) {
    assert.equal(estimateForRequest([example], lang), null);
  }
});
