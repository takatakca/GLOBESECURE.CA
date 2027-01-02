import test from "node:test";
import assert from "node:assert/strict";
import { advanceIntakeField } from "../lib/intake-fields.mjs";

function keyboard(names) {
  const focused = [];
  const checked = [];
  const form = { submit: assert.fail, requestSubmit: assert.fail };
  form.elements = names.map(name => ({
    form, name, tabIndex: 0,
    localName: ["service", "interest"].includes(name) ? "select" :
      name === "message" ? "textarea" : name === "submit" ? "button" : "input",
    type: ({ email: "email", phone: "tel", consent: "checkbox", submit: "submit" })[name] ?? "text",
    getAttribute: () => null, matches: () => false, closest: () => null, getClientRects: () => [{}],
    reportValidity() { checked.push(name); return true; },
    focus() { focused.push(name); }
  }));
  const control = key => form.elements.find(item => item.name === key);
  function press(name, options = {}) {
    let prevented = false;
    advanceIntakeField({
      key: "Enter", currentTarget: control(name), preventDefault() { prevented = true; }, ...options
    });
    return prevented;
  }
  return { focused, checked, control, press };
}

for (const order of [
  ["name", "email", "organization", "phone", "service"],
  ["name", "email", "city", "interest"]
]) {
  test(order.at(-1) + " follows visible fields and stops before the message and consent", () => {
    const rest = ["message", "website", "consent", "submit"];
    const { press, checked, focused } = keyboard([...order, ...rest]);
    for (const name of order.slice(0, -1)) assert.ok(press(name));
    for (const name of [order.at(-1), ...rest]) assert.equal(press(name), false);
    assert.deepEqual(checked, order.slice(0, -1));
    assert.deepEqual(focused, order.slice(1));
  });
}

test("a held key or an unresolved error does not advance or submit", () => {
  const { press, checked, focused, control } = keyboard(["name", "email", "city"]);
  assert.ok(press("name", { repeat: true }));
  assert.deepEqual(checked, []);
  control("name").reportValidity = () => false;
  assert.ok(press("name"));
  control("email").getAttribute = key => key === "aria-invalid" ? "true" : null;
  assert.ok(press("email"));
  assert.deepEqual(focused, []);
});

test("keyboard shortcuts, native composition and Tab remain untouched", () => {
  const { press, checked, focused } = keyboard(["name", "email"]);
  for (const options of [
    { key: "Tab" }, { key: "Escape" }, { defaultPrevented: true },
    { shiftKey: true }, { metaKey: true }, { ctrlKey: true }, { altKey: true },
    { nativeEvent: { isComposing: true } }, { nativeEvent: { keyCode: 229 } }
  ]) assert.equal(press("name", options), false);
  assert.deepEqual(checked, []);
  assert.deepEqual(focused, []);
});

test("hidden, disabled and non-tabbable controls are skipped without falling through to submit", () => {
  for (const override of [
    { type: "hidden" }, { tabIndex: -1 }, { matches: query => query === ":disabled" },
    { closest: () => ({}) }, { getClientRects: () => [] }, { checkVisibility: () => false }
  ]) {
    const { press, focused, control } = keyboard(["email", "website", "city", "interest", "consent", "submit"]);
    Object.assign(control("city"), override);
    assert.ok(press("email"));
    assert.deepEqual(focused, ["interest"]);
    control("interest").tabIndex = -1;
    assert.ok(press("email"));
    assert.deepEqual(focused, ["interest"]);
  }
});
