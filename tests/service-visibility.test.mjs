import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { watchServicePage } from "../lib/service-visibility.mjs";

const client = "/api/client/requests";
const supervisor = "/api/supervision/requests";
const query = { path: [null], service: "chantiers", status: "submitted" };
const page = { requests: [], next_after: null };

function fixture(endpoint, hidden = false) {
  const doc = new EventTarget();
  const win = new EventTarget();
  doc.hidden = hidden;
  const reads = [];
  const published = [];
  function load(url, selection, { signal }) {
    const pending = Promise.withResolvers();
    reads.push({
      url, selection, signal,
      async finish(result) {
        pending.resolve(result);
        await pending.promise;
      },
    });
    return pending.promise;
  }
  const cleanup = watchServicePage(endpoint, query, value => published.push(value), { doc, win, load });
  return {
    reads, published, cleanup,
    hide(value) {
      doc.hidden = value;
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    navigate(type, persisted) {
      win.dispatchEvent(Object.assign(new Event(type), { persisted }));
    },
    detached() {
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      for (const event of ["pagehide", "pageshow"]) assert.equal(getEventListeners(win, event).length, 0);
    },
  };
}

test("visible mount reads once and hiding invalidates even a completed page", async () => {
  const f = fixture(client);
  f.navigate("pageshow", false);
  f.hide(false);
  assert.equal(f.reads.length, 1);
  const first = f.reads[0];
  assert.equal(first.url, client);
  assert.equal(first.selection, query);
  await first.finish({ page });
  assert.equal(first.signal.aborted, false);
  assert.deepEqual(f.published, [{ query, signal: first.signal, page }]);
  assert.equal(f.published[0].signal, first.signal);
  f.hide(true);
  assert.equal(first.signal.aborted, true);
  assert.equal(f.published.at(-1), null);
  f.hide(false);
  f.hide(false);
  assert.equal(f.reads.length, 2);
  const second = f.reads[1];
  assert.notEqual(second.signal, first.signal);
  await second.finish({ error: "Indisponible" });
  assert.deepEqual(f.published.at(-1), { query, signal: second.signal, error: "Indisponible" });
  f.cleanup();
  assert.equal(second.signal.aborted, true);
  f.detached();
});

test("a hidden mount waits for visibility and a late reply cannot replace the restored result", async () => {
  const f = fixture(supervisor, true);
  f.navigate("pageshow", false);
  assert.equal(f.reads.length, 0);
  f.hide(false);
  assert.equal(f.reads.length, 1);
  assert.equal(f.reads[0].url, supervisor);
  f.hide(true);
  assert.equal(f.reads[0].signal.aborted, true);
  assert.equal(f.published.at(-1), null);
  f.hide(false);
  assert.equal(f.reads.length, 2);
  const current = f.reads[1];
  await current.finish({ page });
  const count = f.published.length;
  await f.reads[0].finish({ error: "Ancienne réponse" });
  assert.equal(f.published.length, count);
  assert.deepEqual(f.published.at(-1), { query, signal: current.signal, page });
  f.cleanup();
  f.detached();
});

test("pagehide blocks visibility reads until pageshow and a hidden restoration still waits", async () => {
  const f = fixture(supervisor);
  f.navigate("pagehide", true);
  assert.equal(f.reads[0].signal.aborted, true);
  assert.equal(f.published.at(-1), null);
  f.hide(true);
  f.hide(false);
  assert.equal(f.reads.length, 1);
  f.navigate("pageshow", true);
  f.hide(false);
  assert.equal(f.reads.length, 2);
  await f.reads[1].finish({ page });
  f.navigate("pagehide", true);
  assert.equal(f.reads[1].signal.aborted, true);
  f.hide(true);
  f.navigate("pageshow", true);
  assert.equal(f.reads.length, 2);
  await f.reads[0].finish({ page });
  assert.equal(f.published.at(-1), null);
  f.hide(false);
  assert.equal(f.reads.length, 3);
  f.cleanup();
  f.detached();
});

test("a cached pageshow retires the old page even without a preceding pagehide", async () => {
  const f = fixture(client);
  await f.reads[0].finish({ page });
  f.navigate("pageshow", true);
  assert.equal(f.reads[0].signal.aborted, true);
  assert.equal(f.published.at(-1), null);
  assert.equal(f.reads.length, 2);
  await f.reads[1].finish(null);
  const failed = f.published.at(-1);
  assert.equal(failed.signal, f.reads[1].signal);
  assert.equal(failed.query, query);
  assert.ok(failed.error);
  assert.equal(failed.page, undefined);
  f.cleanup();
  f.detached();
});

test("cleanup aborts without publishing and subsequent navigation or completion does nothing", async () => {
  for (const result of [null, { page }, { error: "Indisponible" }]) {
    const f = fixture(client);
    const count = f.published.length;
    f.cleanup();
    f.detached();
    assert.equal(f.reads[0].signal.aborted, true);
    f.navigate("pagehide", true);
    f.hide(true);
    f.navigate("pageshow", true);
    f.hide(false);
    await f.reads[0].finish(result);
    assert.equal(f.published.length, count);
    assert.equal(f.reads.length, 1);
  }
});

test("a persisted restore also discards a page when the browser skipped pagehide", async () => {
  const f = fixture(client);
  await f.reads[0].finish({ page });
  f.navigate("pageshow", true);
  assert.equal(f.reads[0].signal.aborted, true);
  assert.equal(f.published.at(-1), null);
  assert.equal(f.reads.length, 2);
  assert.equal(f.reads[1].selection, query);
  await f.reads[1].finish({ error: "Accès refusé." });
  assert.equal(f.published.at(-1).page, undefined);
  f.cleanup();
  f.detached();
});
