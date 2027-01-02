import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { beginClientReview } from "../lib/service-client-review.mjs";
import { createServiceSubmission } from "../lib/service-submission.mjs";

const fields = { service: "chantiers", title: "Entrée du site",
  description: "Demande fictive pour vérifier les accès.\nDeuxième entrée." };
const cursor = "123e4567-e89b-42d3-a456-426614174001";

function fixture() {
  const owner = new AbortController();
  const query = { path: [null], status: "", service: "", day: "" };
  const form = { ...fields, title: " " + fields.title, description: fields.description + "  ", consent: true };
  const row = {
    ...fields, id: "123e4567-e89b-82d3-a456-426614174000", status: "submitted",
    created_at: "2024-03-01T12:00:00.000Z", updated_at: "2024-03-01T12:00:00.000Z",
    acknowledged_at: null, closed_at: null
  };
  const current = { query, signal: owner.signal, page: { requests: [row], next_after: null } };
  return { owner, query, current, form };
}

test("review freezes only the trimmed service fields and confirms once without a supplied attempt key", () => {
  const { query, current, form } = fixture();
  form.attemptId = cursor;
  const review = beginClientReview(query, current, form);
  assert.ok(Object.isFrozen(review));
  assert.ok(Object.isFrozen(review.item));
  assert.equal(review.signal, current.signal);
  assert.deepEqual(review.item, fields);
  assert.deepEqual(review.confirm(query, current, { ...form }), { ...fields, consent: true });
  assert.equal(review.confirm(query, current, form), null);
  const cancelled = beginClientReview(query, current, form);
  cancelled.discard();
  assert.equal(cancelled.confirm(query, current, form), null);
});

test("only valid drafts with affirmative consent on an active personal page enter review", () => {
  const { query, current, form, owner } = fixture();
  for (const patch of [
    { service: "chantier" }, { title: "   " }, { description: "Trop court" },
    { consent: false }, { consent: "true" }, { consent: undefined }
  ]) assert.equal(beginClientReview(query, current, { ...form, ...patch }), null);
  for (const snapshot of [null, { ...current, query: { ...query } }, { ...current, page: null },
    { ...current, signal: null }, { ...current, error: "offline" }, { ...current, denied: true }]) {
    assert.equal(beginClientReview(query, snapshot, form), null);
  }
  const supervisor = fixture();
  supervisor.current.page.requests[0].author_sub = "synthetic";
  assert.equal(beginClientReview(supervisor.query, supervisor.current, form), null);
  owner.abort();
  assert.equal(beginClientReview(query, current, form), null);
});

test("a typo, whitespace edit or withdrawn consent consumes the review even if later undone", () => {
  for (const patch of [
    { title: fields.title }, { description: fields.description }, { title: " Entrée du sute" },
    { description: fields.description + "!  " }, { service: "sante" }, { consent: false }
  ]) {
    const { query, current, form } = fixture();
    const original = { ...form };
    const review = beginClientReview(query, current, form);
    Object.assign(form, patch);
    assert.deepEqual(review.item, fields);
    assert.equal(review.confirm(query, current, form), null);
    assert.equal(review.confirm(query, current, original), null);
  }
});

test("discarding an edited review leaves a lost receipt available without a second submission", async () => {
  const { query, current, form } = fixture();
  const calls = [];
  let keys = 0;
  const submit = createServiceSubmission((_, options) => {
    calls.push(options);
    if (options.method === "POST") throw new Error("response lost");
    return serviceJson({ attemptId: cursor, request: null });
  }, () => { keys++; return cursor; });
  const initial = beginClientReview(query, current, form);
  assert.equal((await submit(initial.confirm(query, current, form))).needsChoice, true);
  const edited = { ...form, title: "Nouvelle entrée" };
  const next = beginClientReview(query, current, edited);
  next.discard();
  assert.equal(next.confirm(query, current, edited), null);
  assert.equal((await submit.checkReceipt()).needsChoice, true);
  assert.deepEqual(calls.map(call => call.method), ["POST", "GET"]);
  assert.equal(calls[1].headers["X-Request-Attempt"], cursor);
  assert.equal(keys, 1);
});

test("the original query, snapshot, page and live signal must still own the review", () => {
  for (const change of [
    f => { f.owner.abort(); },
    f => { f.current.signal = new AbortController().signal; },
    f => { f.current.page = { ...f.current.page }; },
    f => { f.current = { ...f.current }; },
    f => { f.query = { ...f.query }; f.current.query = f.query; },
    f => { f.query.path.push(cursor); },
    f => { f.query.status = "submitted"; },
    f => { f.current.page.requests[0].author_sub = "synthetic"; }
  ]) {
    const f = fixture();
    const review = beginClientReview(f.query, f.current, f.form);
    change(f);
    assert.equal(review.confirm(f.query, f.current, f.form), null);
  }
});
