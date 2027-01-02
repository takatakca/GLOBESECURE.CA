import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { currentPublication, visibleReportDraft, watchPendingReports } from "../lib/pending-read.mjs";
import { pendingPage } from "../lib/pending-reports.mjs";

const cursor = "285042dd-72d4-4036-986b-df3c88bc0bbe";
const path = [null, cursor];
const filters = { day: "2027-01-01", category: "access" };
const incident = {
  id: "649dafaf-9e52-4448-abc8-1e41bd850a36", category: "access",
  created_at: "2027-01-02T02:00:00.000Z", summary: "Observation interne pour le contrôle."
};
const draft = Object.freeze({
  incidentId: incident.id, title: "Bilan de visite",
  body: "Le contrôle des accès a été effectué en soirée."
});

function fixture(request) {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  const views = [];
  const stop = watchPendingReports(path, filters, view => views.push(view), { doc, win, request });
  return {
    views, stop,
    hide(value) { doc.hidden = value; doc.dispatchEvent(new Event("visibilitychange")); }
  };
}

test("the same incident and draft require a fresh review after an index-only resume", async () => {
  const calls = [];
  const f = fixture((url, { method }) => {
    calls.push({ url, method });
    return Response.json(pendingPage([incident], cursor, filters));
  });
  await settle();
  const initial = f.views[0];
  assert.equal(visibleReportDraft(incident.id, initial), true);
  assert.equal(initial.path, path);
  assert.equal(initial.filters, filters);
  const approval = { draft, signal: initial.signal };
  const payload = { ...draft, reviewed: true };
  assert.deepEqual(currentPublication(draft, approval, initial, false), payload);
  f.hide(true);
  assert.equal(visibleReportDraft(incident.id, initial), false);
  assert.equal(f.views.at(-1), null);
  assert.equal(currentPublication(draft, approval, initial, false), null);
  f.hide(false);
  await settle();
  const fresh = f.views.at(-1);
  assert.notEqual(fresh.signal, initial.signal);
  assert.equal(currentPublication(draft, approval, fresh, false), null);
  const repeated = { draft, signal: fresh.signal };
  assert.equal(currentPublication(draft, repeated, fresh, true), null);
  assert.equal(currentPublication({ ...draft, title: "Autre titre" }, repeated, fresh, false), null);
  assert.deepEqual(currentPublication(draft, repeated, fresh, false), payload);
  assert.deepEqual(calls, Array.from({ length: 2 }, () => ({
    url: "/api/supervision/reports/pending?cursor=" + cursor + "&day=2027-01-01&category=access", method: "GET"
  })));
  f.stop();
  assert.equal(currentPublication(draft, repeated, fresh, false), null);
});

test("denied or missing incidents after return cannot be approved, even with a fresh signal", async () => {
  for (const reply of [new Response(null, { status: 403 }), Response.json(pendingPage([], cursor, filters),
    { headers: { "X-Pending-Anchor": "valid" } })]) {
    const late = Promise.withResolvers();
    let first;
    const f = fixture((_, { signal }) => {
      if (first) return reply;
      first = signal;
      return late.promise;
    });
    await settle();
    f.hide(true);
    assert.equal(first.aborted, true);
    f.hide(false);
    await settle();
    const current = f.views.at(-1);
    assert.equal(!!current.page, reply.status === 200);
    assert.equal(visibleReportDraft(incident.id, current), false);
    assert.equal(currentPublication(draft, { draft, signal: current.signal }, current, false), null);
    late.resolve(Response.json(pendingPage([incident], cursor, filters)));
    await settle();
    assert.equal(f.views.at(-1), current);
    assert.equal(JSON.stringify(f.views).includes(incident.summary), false);
    f.stop();
  }
});

test("invalid paths and earlier anchors cannot become a selectable incident or silently restart a list", async () => {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  for (const [trail, count] of [
    [[], 0], [[cursor], 0], [[null, null], 0], [[null, "bad"], 0],
    [[null, cursor, cursor.toUpperCase()], 0], [[null, incident.id.toUpperCase(), cursor], 1]
  ]) {
    const views = [], calls = [];
    const stop = watchPendingReports(trail, filters, view => views.push(view), { doc, win,
      request(url) {
        calls.push(url);
        return Response.json(pendingPage([incident], cursor, filters), { headers: { "X-Pending-Anchor": "valid" } });
      }
    });
    await settle();
    assert.equal(calls.length, count);
    if (count) assert.equal(calls[0], "/api/supervision/reports/pending?cursor=" + cursor + "&day=2027-01-01&category=access");
    assert.equal(views.length, 1);
    assert.ok(views[0].error);
    assert.equal(views[0].page, undefined);
    assert.equal(visibleReportDraft(incident.id, views[0]), false);
    assert.equal(JSON.stringify(views[0]).includes(incident.summary), false);
    stop();
  }
});

test("only a matching manual lookup restores an absent incident's draft and never its approval", () => {
  const owner = new AbortController();
  const view = { page: pendingPage([], cursor, filters), signal: owner.signal };
  const fresh = { ...view, signal: new AbortController().signal };
  for (const kind of ["pending", "exists"]) {
    const proof = { kind, incidentId: incident.id, signal: view.signal };
    assert.equal(visibleReportDraft(incident.id, view, proof), true);
    assert.equal(visibleReportDraft(incident.id, fresh, proof), false);
    assert.equal(visibleReportDraft(cursor, view, proof), false);
    assert.equal(visibleReportDraft(incident.id, { ...view, page: null }, proof), false);
    assert.equal(currentPublication(draft, { draft, signal: view.signal }, view, false), null);
  }
  for (const kind of ["denied", "unknown", "invalid", "confirmed"]) {
    assert.equal(visibleReportDraft(incident.id, view, { kind, incidentId: incident.id, signal: view.signal }), false);
  }
  owner.abort();
  assert.equal(visibleReportDraft(incident.id, view, { kind: "pending", incidentId: incident.id, signal: view.signal }), false);
});
