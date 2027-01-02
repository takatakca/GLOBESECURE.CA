import test from "node:test";
import assert from "node:assert/strict";
import { onCheckpointSuspend, retireCheckpointPanel, copyCheckpointCode } from "../lib/checkpoint-suspension.mjs";

const code = "A_1-".repeat(8);
const ref = current => ({ current });

test("suspension observes concealment, departure, freezing and restored pages until detached", () => {
  const doc = Object.assign(new EventTarget(), { hidden: true });
  const win = new EventTarget();
  const show = persisted => win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  const visibility = hidden => { doc.hidden = hidden; doc.dispatchEvent(new Event("visibilitychange")); };
  let calls = 0;
  const detach = onCheckpointSuspend(() => { calls++; }, { doc, win });
  assert.equal(calls, 0);
  visibility(false);
  show(false);
  assert.equal(calls, 0);
  visibility(true);
  assert.equal(calls, 1);
  visibility(false);
  win.dispatchEvent(new Event("pagehide"));
  assert.equal(calls, 2);
  show(true);
  assert.equal(calls, 3);
  doc.dispatchEvent(new Event("freeze"));
  assert.equal(calls, 4);
  detach();
  visibility(true);
  win.dispatchEvent(new Event("pagehide"));
  show(true);
  doc.dispatchEvent(new Event("freeze"));
  assert.equal(calls, 4);
});

test("retiring a panel releases ownership before abort listeners can publish a result", () => {
  for (const writing of [false, true]) {
    const controller = new AbortController();
    const panel = { active: ref(controller), writing: ref(writing), copy: ref({}), locked: ref(false) };
    const observed = [];
    controller.signal.addEventListener("abort", () => {
      observed.push([panel.active.current, panel.writing.current, panel.copy.current, panel.locked.current]);
    });
    assert.equal(retireCheckpointPanel(panel), writing);
    assert.deepEqual(observed, [[null, false, null, true]]);
    assert.equal(retireCheckpointPanel(panel), false);
  }
});

test("only a visible panel can request a copy and receive success or failure", async () => {
  const doc = { hidden: true };
  const copy = ref(null);
  const writes = [];
  const clipboard = { async writeText(value) { writes.push(value); } };
  assert.equal(await copyCheckpointCode(code, copy, { doc, clipboard }), null);
  doc.hidden = false;
  for (const malformed of [null, [code], code.slice(1), "/".repeat(32)]) {
    assert.equal(await copyCheckpointCode(malformed, copy, { doc, clipboard }), null);
  }
  assert.deepEqual(writes, []);
  assert.equal(await copyCheckpointCode(code, copy, { doc, clipboard }), "copied");
  assert.deepEqual(writes, [code]);
  const denied = { async writeText() { throw new Error("simulated refusal"); } };
  assert.equal(await copyCheckpointCode(code, copy, { doc, clipboard: denied }), "failed");
});

test("late copy success and failure are silent after concealment, retirement or a newer copy", async () => {
  for (const reason of ["hidden", "retired", "replaced"]) {
    for (const failed of [false, true]) {
      const doc = { hidden: false };
      const copy = ref(null);
      const first = Promise.withResolvers();
      const second = Promise.withResolvers();
      const clipboard = { writeText: () => first.promise };
      const pending = copyCheckpointCode(code, copy, { doc, clipboard });
      let replacement;
      if (reason === "hidden") doc.hidden = true;
      if (reason === "retired") {
        assert.equal(retireCheckpointPanel({ active: ref(null), writing: ref(false), copy, locked: ref(false) }), false);
        assert.equal(copy.current, null);
      }
      if (reason === "replaced") {
        replacement = copyCheckpointCode(code, copy, { doc, clipboard: { writeText: () => second.promise } });
      }
      if (failed) first.reject(new Error("late refusal"));
      else first.resolve();
      assert.equal(await pending, null);
      if (replacement) {
        second.resolve();
        assert.equal(await replacement, "copied");
      }
    }
  }
});
