import test from "node:test";
import assert from "node:assert/strict";
import { directoryParams, directoryUrl, fetchDirectoryPage, validDirectoryPage } from "../lib/site-directory.mjs";
import { siteDirectoryPage } from "../lib/site-directory-store.mjs";

const id = "123e4567-e89b-42d3-a456-426614174000";
const anchor = "123e4567-e89b-42d3-a456-426614174001";
const site = { id, name: "Sample", city: "Montréal", active: true };

test("directory links use only a view and optional site identifiers", () => {
  const url = new URL(directoryUrl("active", anchor, id), "https://example.test");
  assert.equal(url.pathname, "/api/supervision/sites");
  assert.deepEqual(directoryParams(url.searchParams), { view: "active", after: anchor, selected: id });
  for (const text of ["view=active&after=", "view=active&view=active", "view=active&limit=500",
    "view=all&selected=" + id, "view=all&tenant=other", "after=" + anchor]) {
    assert.equal(directoryParams(new URLSearchParams(text)), null);
  }
});

test("a missing anchor is distinct from a last page retaining an active selection", async () => {
  const read = rows => siteDirectoryPage({ query: async (_, params) => {
    assert.deepEqual(params, ["tenant", anchor, true, id, 101, null]);
    return { rows };
  } }, "tenant", { view: "active", after: anchor, selected: id });
  assert.equal(await read([]), null);
  const page = await read([{ id: null, selected: site }]);
  assert.deepEqual(page, { sites: [], next_after: null, selected: site });
  assert.equal(validDirectoryPage(page, "active", anchor, id), true);
});

test("malformed selections and inactive rows never become assignment options", () => {
  const page = { sites: [site], next_after: null, selected: site };
  const inactive = { ...site, active: false };
  assert.ok(validDirectoryPage(page, "active", anchor, id));
  for (const change of [{ sites: [inactive] }, { sites: [site, site] }, { selected: null },
    { selected: inactive }, { selected: { ...site, id: anchor } }, { next_after: id }]) {
    assert.equal(validDirectoryPage({ ...page, ...change }, "active", anchor, id), false);
  }
});

test("only management pages expose a version and require it for every site", async () => {
  const version = "2028-02-29T18:30:00.005003Z";
  const pool = { query: async () => ({ rows: [{ ...site, version, selected: null }] }) };
  for (const view of ["all", "active"]) {
    const page = await siteDirectoryPage(pool, "tenant", { view, after: null, selected: null });
    assert.deepEqual(page.sites, [view === "all" ? { ...site, version } : site]);
    assert.equal(validDirectoryPage(page, view, null, null), true);
    if (view === "all") {
      for (const invalid of [site, { ...site, version: null }, { ...site, version: "2028-02-29T18:30:00.005Z" }]) {
        assert.equal(validDirectoryPage({ ...page, sites: [invalid] }, view, null, null), false);
      }
    }
  }
});

test("site search is literal, normalized and never silently ignored", () => {
  const params = new URLSearchParams({ view: "active", after: anchor, selected: id });
  const term = "École, 100%_";
  const actual = directoryParams(params, encodeURIComponent(" " + term.normalize("NFD") + " "));
  assert.deepEqual(actual, { view: "active", after: anchor, selected: id, search: term });
  assert.equal(directoryParams(params, encodeURIComponent("𐐀".repeat(140))).search.length, 280);
  for (const malformed of ["", "%20", "a,b", "a%00b", "a%0Ab", "%ED%A0%80", "%", "x".repeat(141)]) {
    assert.equal(directoryParams(params, malformed), null, malformed);
  }
  assert.equal(directoryParams(new URLSearchParams({ view: "all", search: "city" })), null);
});

test("search matches normalized names or cities while an active choice can remain outside the results", () => {
  const other = { ...site, id: anchor, name: "École", city: "Québec" };
  for (const search of ["éCO", "QUÉBEC"]) {
    const data = { sites: [other], next_after: null, selected: site, search };
    const valid = page => validDirectoryPage(page, "active", null, id, search);
    assert.equal(valid(data), true);
    assert.equal(valid({ ...data, sites: [] }), true);
    assert.equal(valid({ ...data, sites: [site] }), false);
    assert.equal(valid({ ...data, search: "old" }), false);
    assert.equal(valid({ ...data, selected: { ...site, active: false } }), false);
    assert.equal(validDirectoryPage(data, "active", null, id), false);
  }
  assert.equal(validDirectoryPage({
    sites: [site], next_after: null, selected: { ...site, city: "Other" }, search: "Montréal"
  }, "active", null, id, "Montréal"), false);
});

test("clearing a search retains the selection and late or repeated pages are discarded", async () => {
  const owner = new AbortController();
  const base = { path: [null], selected: id, search: "Montréal" };
  const page = { sites: [site], selected: site, next_after: null };
  const filtered = { ...page, search: base.search };
  const load = (state, request) => fetchDirectoryPage("active", state, owner.signal, request);
  for (const [search, data] of [[base.search, filtered], ["", page]]) {
    const result = await load({ ...base, search }, async (url, options) => {
      assert.equal(url, "/api/supervision/sites?view=active&selected=" + id);
      assert.equal(options.redirect, "error");
      assert.equal(options.mode, "same-origin");
      assert.equal(options.cache, "no-store");
      assert.deepEqual(options.headers, search ? { "X-Site-Search": encodeURIComponent(search) } : {});
      return { status: 200, json: () => data };
    });
    assert.deepEqual(result, { page: data });
  }
  const read = async () => ({ status: 200, json: () => filtered });
  assert.equal(await load({ ...base, path: [null, id, anchor] }, read), null);
  assert.equal(await load({ ...base, search: "" }, read), null);
  assert.deepEqual(await load(base, async () => ({ status: 404 })), { missing: true });
  assert.equal(await load(base, async () => ({ status: 200, json() { owner.abort(); return filtered; } })), null);
  assert.equal(await load(base, () => assert.fail("outdated request")), null);
});
