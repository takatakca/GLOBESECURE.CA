import test from "node:test";
import assert from "node:assert/strict";
import { directoryParams, directoryUrl, validDirectoryPage } from "../lib/site-directory.mjs";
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
    assert.deepEqual(params, ["tenant", anchor, true, id, 101]);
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
