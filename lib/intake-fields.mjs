export const fieldLimits = Object.freeze({
  name: 100, email: 254, organization: 120, phone: 35, city: 120
});

export function fieldTooLong(name, value) {
  return value.trim().length > fieldLimits[name];
}

function shortField(control) {
  return control.localName === "input" && Object.hasOwn(fieldLimits, control.name) &&
    ["text", "email", "tel"].includes(control.type);
}

function nextStop(control) {
  const menu = control.localName === "select" && ["service", "interest"].includes(control.name);
  return (shortField(control) || menu) && control.tabIndex >= 0 &&
    !control.matches(":disabled") && !control.closest('[hidden], [inert], [aria-hidden="true"]') &&
    control.getClientRects().length > 0 && control.checkVisibility?.({ visibilityProperty: true }) !== false;
}

// Only intercept plain Enter on a short field. Keep the focus change inside
// the keystroke so the mobile keyboard can follow it. Never submit as fallback.
export function advanceIntakeField(event) {
  if (event.key !== "Enter" || event.defaultPrevented || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey || event.nativeEvent?.isComposing ||
      event.nativeEvent?.keyCode === 229) return;
  const field = event.currentTarget;
  if (!shortField(field)) return;
  event.preventDefault();
  if (event.repeat || !field.form || !field.reportValidity() ||
      field.getAttribute("aria-invalid") === "true") return;

  const controls = Array.from(field.form.elements);
  const index = controls.indexOf(field);
  if (index >= 0) controls.slice(index + 1).find(nextStop)?.focus();
}
