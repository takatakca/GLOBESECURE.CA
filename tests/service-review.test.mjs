import test from "node:test";
import assert from "node:assert/strict";
import { beginServiceReview, serviceAuthorLabel } from "../lib/service-review.mjs";

test("review labels distinguish literal escapes, controls and spaces in opaque subjects", () => {
  assert.equal(serviceAuthorLabel("agent77"), "agent77");
  assert.equal(serviceAuthorLabel("a \u202E\u200Bb"), "a\\u{0020}\\u{202E}\\u{200B}b");
  assert.notEqual(serviceAuthorLabel("a\\u{0020}b"), serviceAuthorLabel("a b"));
});

const id = "75478baa-27ed-4c34-82b3-0ed1a20bfe3c";
const other = "66b65be5-a5fd-407a-b196-38feae698e1f";
const created = "2028-02-29T23:59:59.999Z";
const acknowledged = "2028-03-01T00:00:00.000Z";

function fixture(status = "submitted") {
  const owner = new AbortController();
  const query = { path: [null], status: "", service: "", day: "" };
  const row = {
    id, status, service: "chantiers", author_sub: "fixture-author",
    title: "Accès au site", description: "Demande fictive pour vérifier les accès.",
    created_at: created, updated_at: status === "submitted" ? created : acknowledged,
    acknowledged_at: status === "submitted" ? null : acknowledged, closed_at: null
  };
  const current = { query, signal: owner.signal, page: { requests: [row], next_after: null } };
  return { owner, query, row, current };
}

test("confirmation returns only the selected request ID and its next action once", () => {
  for (const [status, action] of [["submitted", "acknowledge"], ["acknowledged", "close"]]) {
    const { query, current, row } = fixture(status);
    current.page.requests.unshift({ ...row, id: other });
    const review = beginServiceReview(query, current, row);
    assert.equal(review.action, action);
    assert.ok(Object.isFrozen(review.item));
    assert.deepEqual(review.item, row);
    assert.notEqual(review.item, row);
    assert.deepEqual(review.confirm(query, current), { id, action });
    assert.equal(review.confirm(query, current), null);
    const cancelled = beginServiceReview(query, current, row);
    cancelled.discard();
    assert.equal(cancelled.confirm(query, current), null);
    assert.equal(row.status, status);
  }
});

test("only a visible, actionable supervisor row can open a review", () => {
  const { owner, query, current, row } = fixture();
  for (const candidate of [null, { ...row }, { ...row, id: other }]) {
    assert.equal(beginServiceReview(query, current, candidate), null);
  }
  for (const snapshot of [null, { ...current, page: null }, { ...current, error: "offline" },
    { ...current, query: { ...query } }, { ...current, signal: null }]) {
    assert.equal(beginServiceReview(query, snapshot, row), null);
  }
  owner.abort();
  assert.equal(beginServiceReview(query, current, row), null);
  for (const status of ["closed", "unknown"]) {
    const item = fixture(status);
    assert.equal(beginServiceReview(item.query, item.current, item.row), null);
  }
  const client = fixture();
  delete client.row.author_sub;
  assert.equal(beginServiceReview(client.query, client.current, client.row), null);
  const malformed = fixture();
  malformed.current.page.requests.push({ ...malformed.row, id: other, author_sub: "" });
  assert.equal(beginServiceReview(malformed.query, malformed.current, malformed.row), null);
});

test("a failed confirmation is consumed even if the old snapshot returns", () => {
  const { query, current, row } = fixture();
  const replacement = { ...query };
  for (const [selection, snapshot] of [
    [replacement, current], [query, { ...current, query: replacement }],
    [replacement, { ...current, query: replacement }],
    [query, { ...current, signal: new AbortController().signal }],
    [query, { ...current, page: { requests: [{ ...row }], next_after: null } }],
    [query, { ...current, error: "offline" }], [query, null]
  ]) {
    const review = beginServiceReview(query, current, row);
    assert.equal(review.confirm(selection, snapshot), null);
    assert.equal(review.confirm(query, current), null);
  }
});

test("aborting or replacing the selected row invalidates an open review", () => {
  for (const change of [
    ({ owner }) => owner.abort(),
    ({ current }) => { current.signal = new AbortController().signal; },
    ({ query }) => { query.status = "submitted"; },
    ({ query }) => { query.path.push(other); },
    ({ current, row }) => { current.page.requests[0] = { ...row }; },
    ({ current }) => { current.page.requests = []; }
  ]) {
    const item = fixture();
    const review = beginServiceReview(item.query, item.current, item.row);
    change(item);
    assert.equal(review.confirm(item.query, item.current), null);
  }
});

test("even an in-place edit of otherwise valid request data requires another review", () => {
  for (const patch of [
    { id: other }, { title: "Autre demande" }, { service: "sante" }, { author_sub: "other" },
    { description: "Nouvelle description de la demande fictive." },
    { created_at: "2028-02-28T23:59:59.999Z" }, { updated_at: "2028-03-01T00:00:00.001Z" },
    { acknowledged_at: null }, { status: "closed", closed_at: acknowledged }
  ]) {
    const { query, current, row } = fixture("acknowledged");
    const review = beginServiceReview(query, current, row);
    Object.assign(row, patch);
    assert.equal(review.confirm(query, current), null, Object.keys(patch)[0]);
  }
});
