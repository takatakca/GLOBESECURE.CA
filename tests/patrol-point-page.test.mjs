import test from "node:test";
import assert from "node:assert/strict";
import { validPatrolPointPage } from "../lib/patrol-point-page.mjs";

const id = n => "df32461b-62fa-4a71-9e8c-" + String(n).padStart(12, "0");
const siteId = id(900);
const siteName = "Site de démonstration";
const point = n => ({
  id: id(n), label: "Entrée " + n, active: true, site_id: siteId, site_name: siteName, site_active: true,
  version: "2028-02-29T12:00:00.123456Z", created_at: "2028-02-29T11:00:00.123Z",
});
const page = (checkpoints, next_after = null) => ({ checkpoints, visits: [], next_after });
const valid = (data, seenIds = []) => validPatrolPointPage(data, { siteId, siteName, seenIds });

test("an empty first page is valid and only a full page can supply its last ID as cursor", () => {
  const points = Array.from({ length: 200 }, (_, i) => point(i + 1));
  assert.equal(valid(page([])), true);
  assert.equal(valid(page([]), [id(1)]), false);
  assert.equal(valid(page(points)), true);
  assert.equal(valid(page(points, id(200))), true);
  assert.equal(valid(page(points, id(199))), false);
  assert.equal(valid(page(points.slice(1), id(200))), false);
  assert.equal(valid(page([...points, point(201)])), false);
});

test("duplicates are rejected across all previous points, regardless of UUID case", () => {
  const seen = Array.from({ length: 400 }, (_, i) => id(i + 1));
  assert.equal(valid(page([point(401)]), seen), true);
  for (const n of [1, 149, 200, 399, 400]) {
    assert.equal(valid(page([point(401), { ...point(n), id: id(n).toUpperCase() }]), seen), false);
  }
  assert.equal(valid(page([point(1)]), [id(1).toUpperCase()]), false);
  assert.equal(valid(page([point(1), point(1)])), false);
  assert.equal(valid(page([point(1), { ...point(2), id: id(1).toUpperCase() }])), false);
});

test("the picker accepts only public active checkpoints belonging to the selected site", () => {
  const data = page([point(1)]);
  for (const invalid of [
    null, [], { checkpoints: [], next_after: null }, { ...data, tenant_id: "other" },
    { ...data, visits: null }, { ...data, visits: [{ id: id(3) }] }, page(null), page([null]),
  ]) assert.equal(valid(invalid), false);
  for (const key of Object.keys(point(1))) {
    const partial = point(1);
    delete partial[key];
    assert.equal(valid(page([partial])), false, key);
  }
  for (const label of ["Est", "x".repeat(120)]) assert.equal(valid(page([{ ...point(1), label }])), true);
  for (const change of [
    { id: "invalid" }, { site_id: id(901) }, { site_name: "Site renommé" }, { code_digest: "private" },
    { active: false }, { active: 1 }, { site_active: false }, { site_active: "true" },
    { label: null }, { label: "ab" }, { label: " Porte" }, { label: "Porte " }, { label: "x".repeat(121) },
  ]) assert.equal(valid(page([point(1), { ...point(2), ...change }])), false, JSON.stringify(change));
});

test("creation times descend with ties allowed and versions keep all six PostgreSQL digits", () => {
  const earlier = { ...point(3), created_at: "2028-02-29T11:00:00.122Z" };
  assert.equal(valid(page([point(1), point(2), earlier])), true);
  assert.equal(valid(page([earlier, point(1)])), false);
  for (const change of [
    { version: "2028-02-29T12:00:00.123Z" }, { version: "2028-02-29T12:00:00.1234567Z" },
    { version: "2027-02-29T12:00:00.123456Z" }, { created_at: "2027-02-29T11:00:00.123Z" },
    { created_at: "2028-02-29T11:00:00Z" }, { created_at: "2028-02-29T11:00:00.123456Z" },
    { created_at: "2028-02-29T06:00:00.123-05:00" },
  ]) assert.equal(valid(page([{ ...point(1), ...change }])), false, JSON.stringify(change));
});
