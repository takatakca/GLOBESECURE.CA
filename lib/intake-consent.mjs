// Browsers may restore a checkbox independently of the rest of a form.
// Remember only an activation for this particular menu and selected option.
export function watchConsent(fieldset, menuName, win = window) {
  const control = name => fieldset.elements.namedItem(name);
  const checkbox = control("consent");
  const menu = control(menuName);
  if (checkbox?.type !== "checkbox" || menu?.type !== "select-one") return null;

  let approved = null;
  function expire() {
    approved = null;
    checkbox.checked = false;
  }
  function activate() {
    // Keyboard and assistive activation also dispatch click. A restored
    // value or a change event on its own is not a new decision.
    approved = checkbox.checked ? menu.value : null;
  }
  function restore(event) {
    if (event.persisted || approved === null) expire();
  }
  function valid() {
    if (control("consent") === checkbox && control(menuName) === menu &&
        checkbox.checked && approved !== null && menu.value === approved) return true;
    expire();
    return false;
  }

  expire();
  checkbox.addEventListener("click", activate);
  menu.addEventListener("change", expire);
  win.addEventListener("pagehide", expire);
  win.addEventListener("pageshow", restore);
  return {
    valid, expire,
    stop() {
      checkbox.removeEventListener("click", activate);
      menu.removeEventListener("change", expire);
      win.removeEventListener("pagehide", expire);
      win.removeEventListener("pageshow", restore);
      expire();
    }
  };
}
