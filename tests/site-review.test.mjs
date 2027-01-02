import test from "node:test";
import assert from "node:assert/strict";
import { fetchSiteReview, validSiteLookup, validSiteReview } from "../lib/site-review.mjs";

const id = "123e4567-e89b-42d3-a456-426614174001";
const site = { id, name: "Édifice Test", city: "Montréal", active: false };
const byName = { name: "ÉDIFICE TEST" };
const byId = { id };

test("review takes one exact selector, never a tenant, partial name or mutable property", () => {
  for (const input of [byId, byName, { name: "abc" }, { name: "x".repeat(140) }]) {
    assert.equal(validSiteLookup(input), true);
  }
  for (const bad of [
    null, [], {}, { id: "bad" }, { id, name: site.name }, { id, active: false }, { name: " A " },
    { name: "Test " }, { name: " Aaa" }, { name: "A\0a" }, { name: "A\na" }, { name: "x".repeat(141) },
    { name: ["Site"] }, { name: "Site", tenant_id: "other" }, { id, action: "setActive" },
  ]) assert.equal(validSiteLookup(bad), false);
});

test("an inactive, different or absent site is still a valid observation for the requested selector", () => {
  for (const lookup of [byId, byName]) {
    assert.equal(validSiteReview({ lookup, site }, lookup), true);
    assert.equal(validSiteReview({ lookup, site: null }, lookup), true);
    assert.equal(validSiteReview({ lookup, site: { ...site, city: "Québec", active: true } }, lookup), true);
    for (const invalid of [
      { lookup }, { site }, { lookup, site, error: "unknown" }, { lookup: { ...lookup, private: "x" }, site },
      { lookup, site: [] }, { lookup, site: { ...site, active: "false" } },
      { lookup, site: { ...site, created_by_sub: "other" } }, { lookup, site: { ...site, city: null } },
    ]) assert.equal(validSiteReview(invalid, lookup), false);
  }
  assert.equal(validSiteReview({ lookup: byId, site: { ...site, name: "Nouveau nom" } }, byId), true);
  assert.equal(validSiteReview({ lookup: byId, site: { ...site, id: id.slice(0, -1) + "2" } }, byId), false);
  assert.equal(validSiteReview({ lookup: byName, site: { ...site, name: "Autre" } }, byName), false);
  assert.equal(validSiteReview({ lookup: byName, site: null }, byId), false);
});

test("a conflicting name can differ in case without ignoring its accents or punctuation", () => {
  const lookup = { name: "éDIFICE DE L’ÎLE" };
  const matches = name => validSiteReview({ lookup, site: { ...site, name } }, lookup);
  assert.equal(matches("Édifice de l’Île"), true);
  assert.equal(matches("ÉDIFICE DE L’ÎLE"), true);
  assert.equal(matches("Edifice de l’Île"), false);
  assert.equal(matches("Édifice de l’Ile"), false);
  assert.equal(matches("Édifice de l'Île"), false);
  assert.equal(matches("Édifice de l’Île sud"), false);
});

test("a review never replays the site command or includes the site name in the URL", async () => {
  const owner = new AbortController();
  const data = { lookup: byName, site };
  let calls = 0;
  const request = async (url, options) => {
    calls++;
    assert.equal(url, "/api/supervision/sites/review");
    assert.equal(options.method, "POST");
    assert.equal(options.cache, "no-store");
    assert.equal(options.mode, "same-origin");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.redirect, "error");
    assert.deepEqual(JSON.parse(options.body), byName);
    return { status: 200, json: () => data };
  };
  assert.deepEqual(await fetchSiteReview(byName, owner.signal, request), data);
  assert.equal(await fetchSiteReview(site, owner.signal, request), null);
  for (const response of [
    { status: 404 }, { status: 503 }, { status: 206 }, { status: 200, redirected: true },
    { status: 200, json: () => ({ lookup: byId, site: null }) },
  ]) assert.equal(await fetchSiteReview(byName, owner.signal, async () => response), null);
  const late = async () => ({ status: 200, json() { owner.abort(); return data; } });
  assert.equal(await fetchSiteReview(byName, owner.signal, late), null);
  assert.equal(await fetchSiteReview(byName, owner.signal, request), null);
  assert.equal(calls, 1);
});
