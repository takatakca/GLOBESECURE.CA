import test from "node:test";
import assert from "node:assert/strict";
import { bindMobileMenu } from "../lib/mobile-menu.mjs";

function surface() {
  let listeners = [];
  return {
    addEventListener(type, listener, capture = false) { listeners.push({ type, listener, capture }); },
    removeEventListener(type, listener, capture = false) {
      listeners = listeners.filter(item => item.type !== type || item.listener !== listener || item.capture !== capture);
    },
    emit(type, init = {}) {
      const event = { type, target: this, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }, ...init };
      for (const item of listeners) if (item.type === type) item.listener(event);
      return event;
    },
    get empty() { return listeners.length === 0; }
  };
}

function fixture(matches = true) {
  const media = Object.assign(surface(), { matches });
  const view = surface();
  view.matchMedia = query => {
    assert.equal(query, "(max-width: 1050px)");
    return media;
  };
  const doc = Object.assign(surface(), { defaultView: view });
  const summary = { focuses: 0, focus() { this.focuses++; }, closest: () => null };
  const link = { closest: selector => selector === "a[href]" ? link : null };
  const icon = { closest: link.closest };
  const menu = Object.assign(surface(), {
    open: true, ownerDocument: doc,
    contains: target => [menu, summary, link, icon].includes(target),
    querySelector: selector => selector === "summary" ? summary : null
  });
  const cleanup = bindMobileMenu(menu);
  return { menu, doc, view, media, summary, link, icon, cleanup };
}

test("Escape consumes the key and restores summary focus only for an open menu", () => {
  const { menu, summary, cleanup } = fixture();
  for (const init of [{ key: "Enter" }, { key: "Escape", isComposing: true }, { key: "Escape", defaultPrevented: true }]) {
    menu.emit("keydown", { ...init, preventDefault: assert.fail });
    assert.equal(menu.open, true);
    assert.equal(summary.focuses, 0);
  }
  assert.equal(menu.emit("keydown", { key: "Escape" }).defaultPrevented, true);
  assert.equal(menu.open, false);
  assert.equal(summary.focuses, 1);
  assert.equal(menu.emit("keydown", { key: "Escape" }).defaultPrevented, false);
  assert.equal(summary.focuses, 1);
  cleanup();
});

test("link clicks, including nested icons, close the menu without cancelling navigation", () => {
  const { menu, summary, link, icon, cleanup } = fixture();
  menu.emit("click", { target: summary });
  assert.equal(menu.open, true);
  for (const target of [link, icon]) {
    menu.open = true;
    assert.equal(menu.emit("click", { target }).defaultPrevented, false);
    assert.equal(menu.open, false);
  }
  assert.equal(summary.focuses, 0);
  cleanup();
});

test("outside pointer and focus events close the menu without moving focus", () => {
  const { menu, doc, link, summary, cleanup } = fixture();
  for (const type of ["pointerdown", "focusin"]) {
    menu.open = true;
    doc.emit(type, { target: link });
    assert.equal(menu.open, true);
    assert.equal(doc.emit(type, { target: {} }).defaultPrevented, false);
    assert.equal(menu.open, false);
  }
  assert.equal(summary.focuses, 0);
  cleanup();
});

test("leaving mobile width or hiding the page closes the menu and cleanup removes all listeners", () => {
  const desktop = fixture(false);
  assert.equal(desktop.menu.open, false);
  desktop.cleanup();
  const { menu, doc, view, media, summary, cleanup } = fixture();
  media.emit("change", { matches: true });
  assert.equal(menu.open, true);
  media.matches = false;
  media.emit("change", { matches: false });
  assert.equal(menu.open, false);
  media.matches = true;
  menu.open = true;
  view.emit("pagehide");
  assert.equal(menu.open, false);
  assert.equal(summary.focuses, 0);
  cleanup();
  for (const target of [menu, doc, view, media]) assert.equal(target.empty, true);
});
