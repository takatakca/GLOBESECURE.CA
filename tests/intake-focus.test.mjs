import test from "node:test";
import assert from "node:assert/strict";
import { focusBeforeDisable, markInvalid } from "../lib/intake-focus.mjs";

test("focus moves synchronously from the active fieldset to its feedback", async () => {
  const input = {}, submit = {}, outside = {};
  const ownerDocument = { activeElement: input };
  const fieldset = { ownerDocument, contains: node => node === input || node === submit };
  let calls = 0;
  const feedback = { focus() { calls++; ownerDocument.activeElement = this; } };
  for (const control of [input, submit]) {
    ownerDocument.activeElement = control;
    focusBeforeDisable(fieldset, feedback);
    assert.equal(ownerDocument.activeElement, feedback);
  }
  assert.equal(calls, 2);
  for (const target of [outside, null, feedback]) {
    ownerDocument.activeElement = target;
    focusBeforeDisable(fieldset, feedback);
    assert.equal(ownerDocument.activeElement, target);
  }
  ownerDocument.activeElement = input;
  focusBeforeDisable(fieldset, null);
  focusBeforeDisable(null, feedback);
  await Promise.resolve();
  assert.equal(ownerDocument.activeElement, input);
  assert.equal(calls, 2);
});

test("the named control receives the error description before focus and cleanup restores its attributes", () => {
  for (const [original, description] of [
    [{}, "feedback"],
    [{ "aria-invalid": "false", "aria-describedby": "hint limit" }, "hint limit feedback"],
    [{ "aria-invalid": "grammar", "aria-describedby": "" }, "feedback"],
    [{ "aria-describedby": "existing" }, "existing feedback"],
    [{ "aria-describedby": "hint  feedback\tlimit" }, "hint feedback limit"]
  ]) {
    const attributes = new Map(Object.entries(original));
    const focused = [];
    const control = {
      getAttribute: key => attributes.get(key) ?? null,
      setAttribute: (key, value) => attributes.set(key, String(value)),
      removeAttribute: key => attributes.delete(key),
      focus() { focused.push(Object.fromEntries(attributes)); }
    };
    const fieldset = { elements: { namedItem: name => name === "message" ? control : null } };
    const cleanup = markInvalid(fieldset, "message", "feedback");
    const marked = { "aria-invalid": "true", "aria-describedby": description };
    assert.deepEqual(focused, [marked]);
    assert.deepEqual(Object.fromEntries(attributes), marked);
    cleanup();
    assert.deepEqual(Object.fromEntries(attributes), original);
    assert.equal(focused.length, 1);
  }
});

test("a missing fieldset, absent field or nonfocusable collection is harmless", () => {
  const fieldset = { elements: { namedItem: name => name === "group" ? { length: 2 } : null } };
  assert.doesNotThrow(() => markInvalid(null, "message", "feedback"));
  assert.doesNotThrow(() => markInvalid(fieldset, "missing", "feedback"));
  assert.doesNotThrow(() => markInvalid(fieldset, "group", "feedback"));
});
