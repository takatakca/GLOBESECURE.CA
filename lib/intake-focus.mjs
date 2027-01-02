// Move focus once, before React disables the fieldset. The feedback group
// survives every response, so a slow request never needs to reclaim focus.
export function focusBeforeDisable(fieldset, feedback) {
  if (fieldset && feedback && fieldset.contains(fieldset.ownerDocument.activeElement)) {
    feedback.focus();
  }
}

export function markInvalid(fieldset, name, feedbackId) {
  const control = fieldset?.elements.namedItem(name);
  if (typeof control?.focus !== "function") return;
  const invalid = control.getAttribute("aria-invalid");
  const description = control.getAttribute("aria-describedby");
  const ids = new Set(description?.split(/\s+/).filter(Boolean));
  ids.add(feedbackId);
  control.setAttribute("aria-invalid", "true");
  control.setAttribute("aria-describedby", [...ids].join(" "));
  control.focus();
  return () => {
    for (const [attr, value] of [["aria-invalid", invalid], ["aria-describedby", description]]) {
      if (value == null) control.removeAttribute(attr);
      else control.setAttribute(attr, value);
    }
  };
}
