import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { setImmediate as settle } from "node:timers/promises";
import { watchReportIndex } from "../lib/report-index-watch.mjs";

const query = { term: "Visite", from: "2026-11-01", to: "2026-11-01",
  path: [null, "75478baa-27ed-4c34-82b3-0ed1a20bfe3c"] };
const page = { reports: [{ id: "123e4567-e89b-42d3-a456-426614174000",
  title: "Visite du matin", published_at: "2026-11-01T06:30:00.000Z" }], next_after: null };
const ok = () => Response.json(page, { headers: { "X-Report-Filters": "title+period" } });

function session() {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  const reads = [], results = [];
  function request(url, options) {
    const pending = Promise.withResolvers();
    reads.push({ url, options, ...pending });
    return pending.promise;
  }
  return {
    reads, results,
    start: () => watchReportIndex(query, value => results.push(value), { doc, win, request }),
    restore() { win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); },
    hide(hidden) { doc.hidden = hidden; doc.dispatchEvent(new Event("visibilitychange")); },
    assertStopped() {
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      for (const event of ["pageshow", "pagehide"]) assert.equal(getEventListeners(win, event).length, 0);
    }
  };
}

test("a denied document revokes the title page synchronously and retry reads only the same index", async () => {
  const f = session();
  const dispose = f.start();
  await settle();
  f.reads[0].resolve(ok());
  await settle();
  const initial = f.results.at(-1);
  assert.deepEqual(initial.page, page);
  initial.denyAccess();
  assert.equal(initial.signal.aborted, true);
  const denied = f.results.at(-1);
  assert.deepEqual(denied, { accessDenied: true, error: denied.error });
  assert.doesNotMatch(denied.error, /Visite/);
  f.assertStopped();
  f.hide(true);
  f.hide(false);
  f.restore();
  await settle();
  assert.equal(f.reads.length, 1);
  dispose();
  const retry = f.start();
  await settle();
  assert.equal(f.reads.length, 2);
  for (const { url, options } of f.reads) {
    assert.equal(url, "/api/client/reports/index?after=" + query.path[1]);
    assert.equal(options.headers["X-Report-Title"], query.term);
    assert.equal(options.headers["X-Report-From"], query.from);
    assert.equal(options.headers["X-Report-To"], query.to);
  }
  f.reads[1].resolve(ok());
  await settle();
  initial.denyAccess();
  assert.deepEqual(f.results.at(-1).page, page);
  assert.equal(f.results.at(-1).signal.aborted, false);
  retry();
  f.assertStopped();
});

test("only the current index refusal can stop a restored search", async () => {
  const f = session();
  const dispose = f.start();
  await settle();
  f.restore();
  await settle();
  f.reads[0].resolve(new Response(null, { status: 403 }));
  f.reads[1].resolve(ok());
  await settle();
  assert.deepEqual(f.results.at(-1).page, page);
  f.hide(true);
  assert.equal(f.results.at(-1), null);
  f.hide(false);
  await settle();
  f.reads[2].resolve(new Response(null, { status: 401 }));
  await settle();
  assert.equal(f.results.at(-1).accessDenied, true);
  f.assertStopped();
  f.restore();
  await settle();
  assert.equal(f.reads.length, 3);
  dispose();
});
