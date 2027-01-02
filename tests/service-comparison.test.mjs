import test from "node:test";
import assert from "node:assert/strict";
import { catalog, servicePath } from "../lib/service-catalog.mjs";
import { montrealSteps } from "../lib/montreal-steps.mjs";
import { comparisonOptions } from "../lib/service-comparison.mjs";
import { chooseService } from "../lib/comparison-pair.mjs";

const initial = Object.freeze(["entreprises", "commerces"]);

for (const lang of ["fr", "en", "es"]) {
  test(lang + " comparison uses the published catalog and first local preparation step", () => {
    const options = comparisonOptions(lang);
    assert.equal(options.length, 6);
    assert.deepEqual(options, catalog(lang).map(({ key, label, summary, points }) => ({
      key, label, summary, points, prepare: montrealSteps[key][lang][0], href: servicePath(lang, key)
    })));
  });

  test(lang + " allows all 30 ordered pairs without changing the other selection", () => {
    const options = comparisonOptions(lang);
    const original = structuredClone(options);
    const keys = options.map(option => option.key);
    const reached = new Set();
    for (const left of keys) {
      // Free the right-hand choice first when moving it to the left.
      const start = left === initial[1]
        ? chooseService(options, initial, 1, keys.find(key => !initial.includes(key)))
        : initial;
      const pair = Object.freeze(chooseService(options, Object.freeze(start), 0, left));
      assert.deepEqual(pair, [left, start[1]]);
      for (const right of keys) {
        if (left === right) continue;
        const next = chooseService(options, pair, 1, right);
        assert.deepEqual(next, [left, right]);
        reached.add(next.join("/"));
        assert.deepEqual(chooseService(options, next, 0, right), [left, right]);
        assert.deepEqual(chooseService(options, next, 1, left), [left, right]);
      }
    }
    assert.equal(reached.size, 30);
    assert.deepEqual(options, original);
  });

  test(lang + " rejects unknown keys and invalid selection positions", () => {
    const options = comparisonOptions(lang);
    for (const key of ["", "autre", " sante", "SANTE", "/services/sante", ["sante"], null, undefined]) {
      for (const index of [0, 1]) assert.deepEqual(chooseService(options, initial, index, key), initial);
    }
    for (const index of [-1, 2, 0.5, "0", "1", null, false, undefined]) {
      assert.deepEqual(chooseService(options, initial, index, "sante"), initial);
    }
  });
}

test("comparison options reject unknown languages", () => {
  for (const lang of ["", "fr-CA", "EN", "de", "__proto__", ["en"], null, undefined]) {
    assert.throws(() => comparisonOptions(lang));
  }
});
