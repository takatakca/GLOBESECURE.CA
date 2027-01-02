import test from "node:test";
import assert from "node:assert/strict";
import { checkpointReceipt, requestCheckpointChange } from "../lib/checkpoint-receipt.mjs";
import { validCheckpointPage, validPointSites } from "../lib/patrol-point-page.mjs";
import { reconcileCheckpointReceipt } from "../lib/checkpoint-version.mjs";
import { withPatrolDeadline } from "../lib/patrol-deadline.mjs";
import { retireCheckpointPanel } from "../lib/checkpoint-suspension.mjs";

const id = "ac2931ff-f7b4-4627-83c2-000000000001";
const siteId = "ac2931ff-f7b4-4627-83c2-000000000002";
const point = {
  id, label: "Entrée test", site_id: siteId, site_name: "Site test", site_active: true,
  version: "2028-02-29T11:00:00.123456Z",
};
const previous = { ...point, active: true, created_at: "2028-02-29T11:00:00.123Z" };
const next = { ...point, version: "2028-02-29T11:00:00.123457Z" };
const create = { method: "POST", body: { siteId, label: point.label }, siteName: point.site_name };
const patch = (operation, row = previous) => ({
  method: "PATCH", previous: row, body: { id, version: row.version, siteActive: row.site_active, ...operation },
});
const rotate = patch({ action: "rotate" });
const toggle = patch({ active: false });
const code = "A_1-".repeat(8);
const issued = checkpoint => ({ checkpoint, code, notice: "Code de test à usage unique." });
const created = issued(previous);
const rotated = issued({ ...next, active: true });
const disabled = { checkpoint: { ...next, active: false } };
const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });

test("leaving during issue or rotation retires the code and never replays the write", async () => {
  for (const [change, status, receipt] of [[create, 201, created], [rotate, 200, rotated]]) {
    const pending = Promise.withResolvers();
    const started = Promise.withResolvers();
    const controller = new AbortController();
    const panel = { active: { current: controller }, writing: { current: true },
      locked: { current: false }, copy: { current: null } };
    const methods = [];
    const result = requestCheckpointChange(change, controller.signal, {
      request: async (_, options) => {
        methods.push(options.method);
        return { status, headers, json() { started.resolve(options.signal); return pending.promise; } };
      }
    });
    const signal = await started.promise;
    assert.equal(retireCheckpointPanel(panel), true);
    assert.equal(signal.aborted, true);
    const nextRead = new AbortController();
    panel.active.current = nextRead;
    pending.resolve(receipt);
    assert.deepEqual(await result, { kind: "uncertain" });
    assert.equal(panel.active.current, nextRead);
    assert.equal(nextRead.signal.aborted, false);
    assert.deepEqual(methods, [change.method]);
  }
});

test("a confirmed write and a separate refresh have independent deadlines", async () => {
  const owner = new AbortController();
  const timers = new Map();
  const clock = {
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  };
  const sent = [];
  const request = async (url, options) => {
    sent.push([url, options]);
    return { status: 200, headers, json: async () => rotated };
  };
  const result = await requestCheckpointChange(rotate, owner.signal, { request, clock });
  assert.equal(result.kind, "issued");
  assert.equal(timers.size, 0);
  const pending = withPatrolDeadline(owner.signal, () => new Promise(() => {}), clock);
  assert.deepEqual([...timers.values()], [15000]);
  for (const stop of timers.keys()) stop();
  assert.equal(await pending, null);
  assert.equal(result.receipt.code, code);
  assert.equal(owner.signal.aborted, false);
  assert.equal(timers.size, 0);
  assert.equal(sent.length, 1);
  const [[url, options]] = sent;
  assert.equal(url, "/api/supervision/patrol");
  assert.equal(options.method, "PATCH");
  assert.equal(options.redirect, "error");
  assert.equal(options.mode, "same-origin");
  assert.equal(options.cache, "no-store");
  assert.deepEqual(JSON.parse(options.body), rotate.body);
});

test("a late reply never reveals a one-time code or retries an uncertain write", async () => {
  const waiting = Promise.withResolvers();
  const reading = Promise.withResolvers();
  let expire;
  const clock = { setTimeout(fn) { expire = fn; }, clearTimeout() { expire = null; } };
  let calls = 0;
  const request = async (_url, { signal }) => {
    calls++;
    return { status: 201, headers, json() { reading.resolve(signal); return waiting.promise; } };
  };
  const result = requestCheckpointChange(create, new AbortController().signal, { request, clock });
  const signal = await reading.promise;
  expire();
  assert.deepEqual(await result, { kind: "uncertain" });
  assert.equal(signal.aborted, true);
  waiting.resolve(created);
  assert.deepEqual(await result, { kind: "uncertain" });
  assert.equal(expire, null);
  assert.equal(calls, 1);
});

test("even a matching receipt remains unread when its response is partial or cacheable", async () => {
  for (const [change, status, body] of [[create, 201, created], [rotate, 200, rotated], [toggle, 200, disabled]]) {
    for (const [key, value] of [
      ["content-range", "bytes 0-10/11"], ["content-type", "text/plain"],
      ["cache-control", "private"], ["cache-control", "public, no-store"], ["cache-control", null]
    ]) {
      const altered = new Headers(headers);
      if (value === null) altered.delete(key);
      else altered.set(key, value);
      let requests = 0, reads = 0;
      const request = async () => {
        requests++;
        return { status, headers: altered, json() { reads++; return body; } };
      };
      const result = await requestCheckpointChange(change, new AbortController().signal, { request });
      assert.deepEqual(result, { kind: "uncertain" });
      assert.equal(requests, 1);
      assert.equal(reads, 0);
    }
  }
});

test("unexpected and denied responses never supply display text or bearer data", async () => {
  for (const [status, kind] of [[401, "denied"], [403, "denied"], [404, "stale"], [409, "stale"],
    [400, "invalid"], [503, "uncertain"], [202, "uncertain"], [200, "uncertain"], [201, "uncertain"]]) {
    let bodyRead = false;
    const request = async () => ({ status, redirected: status === 201,
      json() { bodyRead = true; return { error: code, ...created }; } });
    assert.deepEqual(await requestCheckpointChange(create, new AbortController().signal, { request }), { kind });
    assert.equal(bodyRead, false);
  }
});

test("the refresh accepts maintenance rows, rejects misplaced data and retires a mismatched code", () => {
  const directory = { checkpoints: [{ ...previous, active: false }], visits: [], next_after: null };
  assert.equal(validCheckpointPage(directory, []), true);
  assert.equal(validCheckpointPage(directory, [id]), false);
  assert.equal(validCheckpointPage({ ...directory, visits: [point] }, []), false);
  assert.equal(validCheckpointPage({ ...directory, checkpoints: [{ ...previous, code }] }, []), false);
  const site = { id: siteId, name: point.site_name, city: "", active: true,
    created_at: previous.created_at, updated_at: previous.created_at };
  assert.equal(validPointSites({ sites: [site] }), true);
  for (const sites of [[null], [site, site], [{ ...site, active: 1 }], [{ ...site, code }]]) {
    assert.equal(validPointSites({ sites }), false);
  }
  const { receipt } = checkpointReceipt(create, 201, created);
  for (const patch of [{ label: "Porte nord" }, { site_id: id }, { active: false }]) {
    assert.deepEqual(reconcileCheckpointReceipt(receipt, [{ ...previous, ...patch }]), { outdated: true });
  }
});

test("creation confirms the selected site, label and precise creation timestamp", () => {
  const expected = { kind: "issued", receipt: { ...point, code } };
  assert.deepEqual(checkpointReceipt(create, 201, created), expected);
  const padded = { ...create, body: { siteId, label: "  Entrée test  " } };
  assert.deepEqual(checkpointReceipt(padded, 201, created), expected);
  assert.equal(checkpointReceipt(create, 201, rotated), null);
  for (const change of [
    { id: "bad" }, { active: false }, { site_active: false }, { created_at: "2028-02-29T11:00:00.124Z" },
    { created_at: point.version }, { version: "2028-02-29T11:00:00.123Z" },
    { version: "2027-02-29T11:00:00.123456Z", created_at: "2027-02-29T11:00:00.123Z" },
  ]) assert.equal(checkpointReceipt(create, 201, issued({ ...previous, ...change })), null);
});

test("rotation advances the version by one microsecond without reactivating a suspended site", () => {
  for (const site_active of [true, false]) {
    const change = patch({ action: "rotate" }, { ...previous, site_active });
    const current = { ...next, site_active };
    assert.deepEqual(checkpointReceipt(change, 200, issued({ ...current, active: true })),
      { kind: "issued", receipt: { ...current, code } });
    assert.equal(checkpointReceipt(change, 200, issued({ ...current, active: false })), null);
    assert.equal(checkpointReceipt(change, 200, issued({ ...current, active: true, site_active: !site_active })), null);
  }
  assert.equal(checkpointReceipt(patch({ action: "rotate" }, { ...previous, active: false }), 200, rotated), null);
});

test("only creation and rotation can issue a valid marker", () => {
  for (const [change, status, data] of [[create, 201, created], [rotate, 200, rotated]]) {
    const { checkpoint, notice } = data;
    for (const invalid of [
      { checkpoint }, { checkpoint, code }, { checkpoint, notice }, { ...data, notice: null },
      { ...data, code: code.slice(1) }, { ...data, code: code + "a" }, { ...data, code: [code] },
      { ...data, code: "/".repeat(32) },
    ]) assert.equal(checkpointReceipt(change, status, invalid), null);
  }
});

test("a toggle confirms the requested state without returning a code", () => {
  assert.deepEqual(checkpointReceipt(toggle, 200, disabled), { kind: "updated" });
  const enable = patch({ active: true }, { ...previous, active: false });
  const enabled = { checkpoint: { ...next, active: true } };
  assert.deepEqual(checkpointReceipt(enable, 200, enabled), { kind: "updated" });
  assert.equal(checkpointReceipt(toggle, 200, enabled), null);
  assert.equal(checkpointReceipt(enable, 200, disabled), null);
  assert.equal(checkpointReceipt(toggle, 200, { ...disabled, code }), null);
  assert.equal(checkpointReceipt(toggle, 200, { ...disabled, notice: "Unexpected" }), null);
  assert.equal(checkpointReceipt(enable, 200, rotated), null);
});

test("PATCH receipts must match the selected checkpoint and advance its exact version", () => {
  const mixed = patch({ action: "rotate", active: false });
  assert.equal(checkpointReceipt(mixed, 200, rotated), null);
  assert.equal(checkpointReceipt(mixed, 200, disabled), null);
  for (const [change, data] of [[rotate, rotated], [toggle, disabled]]) {
    for (const mismatch of [
      { id: siteId }, { site_active: false }, { created_at: previous.created_at },
      { version: point.version }, { version: "2028-02-29T11:00:00.123455Z" }, { version: "2028-02-29T11:00:01.123Z" },
    ]) assert.equal(checkpointReceipt(change, 200, { ...data, checkpoint: { ...data.checkpoint, ...mismatch } }), null);
    for (const mismatch of [{ id: siteId }, { version: "2028-02-29T11:00:00.123455Z" }, { siteActive: false }]) {
      assert.equal(checkpointReceipt({ ...change, body: { ...change.body, ...mismatch } }, 200, data), null);
    }
  }
});

test("wrong status, mixed responses and unexpected checkpoint fields never confirm a change", () => {
  for (const [change, status, data] of [[create, 201, created], [rotate, 200, rotated], [toggle, 200, disabled]]) {
    assert.equal(checkpointReceipt(change, status === 201 ? 200 : 201, data), null);
    assert.equal(checkpointReceipt(change, 409, data), null);
    for (const invalid of [null, [], { ...data, error: "conflict" }, { ...data, checkpoint: null }]) {
      assert.equal(checkpointReceipt(change, status, invalid), null);
    }
    for (const mismatch of [
      { label: "Autre entrée" }, { site_id: id }, { site_name: "Autre site" }, { code_digest: "private" },
    ]) assert.equal(checkpointReceipt(change, status, { ...data, checkpoint: { ...data.checkpoint, ...mismatch } }), null);
    for (const key of Object.keys(data.checkpoint)) {
      const checkpoint = { ...data.checkpoint };
      delete checkpoint[key];
      assert.equal(checkpointReceipt(change, status, { ...data, checkpoint }), null, key);
    }
  }
});
