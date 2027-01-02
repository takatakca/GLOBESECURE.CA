// The native disclosure owns toggling and announces its expanded state.
// Only Escape explicitly moves focus. A new target keeps focus on exit.
export function bindMobileMenu(menu) {
  const doc = menu.ownerDocument;
  const view = doc.defaultView;
  const mobile = view.matchMedia("(max-width: 1050px)");
  const close = () => { menu.open = false; };
  const outside = event => {
    if (menu.open && !menu.contains(event.target)) close();
  };
  const escape = event => {
    if (!menu.open || event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    close();
    menu.querySelector("summary").focus();
  };
  const follow = event => {
    if (menu.open && event.target.closest?.("a[href]")) close();
  };
  const resize = event => { if (!event.matches) close(); };

  if (!mobile.matches) close();
  menu.addEventListener("keydown", escape);
  menu.addEventListener("click", follow);
  doc.addEventListener("pointerdown", outside, true);
  doc.addEventListener("focusin", outside, true);
  view.addEventListener("pagehide", close);
  mobile.addEventListener("change", resize);
  return () => {
    menu.removeEventListener("keydown", escape);
    menu.removeEventListener("click", follow);
    doc.removeEventListener("pointerdown", outside, true);
    doc.removeEventListener("focusin", outside, true);
    view.removeEventListener("pagehide", close);
    mobile.removeEventListener("change", resize);
  };
}
