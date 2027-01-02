import test from "node:test";
import assert from "node:assert/strict";
import { watchConsent } from "../lib/intake-consent.mjs";

function fixture(name) {
  const win = new EventTarget();
  const checkbox = Object.assign(new EventTarget(), { type: "checkbox", checked: true });
  const menu = Object.assign(new EventTarget(), { type: "select-one", value: "first" });
  const controls = { consent: checkbox, [name]: menu, message: { value: "Présentation fictive" } };
  const fieldset = { elements: { namedItem: key => controls[key] } };
  const guard = watchConsent(fieldset, name, win);
  function choose(checked = true) {
    checkbox.checked = checked;
    checkbox.dispatchEvent(new Event("click"));
    checkbox.dispatchEvent(new Event("change"));
  }
  function show(persisted) {
    win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  }
  return { win, checkbox, menu, controls, fieldset, guard, choose, show };
}

for (const name of ["service", "interest"]) {
  test(name + " requires activation, including after browser history restores a checked value", () => {
    const { win, checkbox, controls, guard, choose, show } = fixture(name);
    assert.equal(checkbox.checked, false);
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change"));
    assert.equal(guard.valid(), false);
    assert.equal(checkbox.checked, false);
    choose();
    show(false); // First load can finish after the visitor has already interacted.
    assert.equal(guard.valid(), true);
    win.dispatchEvent(new Event("pagehide"));
    assert.equal(checkbox.checked, false);
    checkbox.checked = true;
    show(true);
    assert.equal(guard.valid(), false);
    choose();
    show(true);
    assert.equal(checkbox.checked, false);
    choose();
    choose(false);
    checkbox.checked = true;
    assert.equal(guard.valid(), false);
    assert.equal(controls.message.value, "Présentation fictive");
    guard.stop();
  });

  test(name + " invalidates a change even if the original option is later restored", () => {
    const { menu, checkbox, controls, guard, choose } = fixture(name);
    choose();
    menu.value = "second";
    menu.dispatchEvent(new Event("change"));
    menu.value = "first";
    assert.equal(checkbox.checked, false);
    assert.equal(guard.valid(), false);
    choose();
    menu.value = "second"; // Silent restore without a change event.
    assert.equal(guard.valid(), false);
    choose();
    assert.equal(guard.valid(), true);
    controls[name] = { type: "select-one", value: menu.value };
    assert.equal(guard.valid(), false);
    guard.stop();
  });

  test(name + " preserves consent for local corrections but releases it on review and cleanup", () => {
    const { win, checkbox, controls, fieldset, guard, choose } = fixture(name);
    choose();
    controls.message.value = "Autre texte fictif";
    assert.equal(guard.valid(), true);
    assert.equal(guard.valid(), true);
    guard.expire();
    assert.equal(guard.valid(), false);
    assert.equal(controls.message.value, "Autre texte fictif");
    choose();
    assert.equal(guard.valid(), true);
    guard.stop();
    assert.equal(checkbox.checked, false);
    choose();
    win.dispatchEvent(new Event("pagehide"));
    assert.equal(checkbox.checked, true);
    assert.equal(guard.valid(), false);
    controls.consent = { length: 2 };
    assert.equal(watchConsent(fieldset, name, win), null);
  });
}
