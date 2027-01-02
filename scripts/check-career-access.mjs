import assert from "node:assert/strict";

// Inspect the initial HTML, including boolean attributes rendered as checked="".
function attributes(tag) {
  const pairs = tag.matchAll(/\s([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g);
  return Object.fromEntries(Array.from(pairs, ([, key, double, single, bare]) =>
    [key.toLowerCase(), double ?? single ?? bare ?? ""]));
}

export function assertIntakeConsent(form, path) {
  const controls = Array.from(form.matchAll(/<(input|select|textarea|button)\b[^>]*>/gi),
    ([tag, name]) => ({ name: name.toLowerCase(), attrs: attributes(tag) }))
    .filter(control => control.attrs.name === "consent");
  assert.equal(controls.length, 1, path + " consent control");
  const [{ name, attrs }] = controls;
  assert.equal(name, "input", path + " consent input");
  assert.equal(attrs.type?.toLowerCase(), "checkbox", path + " consent checkbox");
  assert.ok(Object.hasOwn(attrs, "required"), path + " consent must be required");
  assert.equal(attrs.autocomplete?.toLowerCase(), "off", path + " consent autocomplete");
  assert.equal(Object.hasOwn(attrs, "checked"), false, path + " consent must start unchecked");
}

export function assertCareerAccess(html, path, state) {
  assert.ok(state === "available" || state === "unavailable", path + " unexpected intake state");
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, "");
  const tags = Array.from(markup.matchAll(/<([a-z][\w:-]*)\b[^>]*>/gi),
    ([tag, name]) => ({ name: name.toLowerCase(), attrs: attributes(tag) }));
  const states = tags.filter(tag => tag.name === "section" && "data-intake" in tag.attrs);
  assert.deepEqual(states.map(tag => tag.attrs["data-intake"]), [state], path + " intake status");
  const links = tags.filter(tag => tag.name === "a").map(tag => tag.attrs.href?.trim());
  assert.ok(links.includes("/confidentialite"), path + " missing privacy link");
  assert.ok(!links.some(href => /^(tel|mailto):/i.test(href)), path + " unexpected phone or email link");
  assert.ok(!tags.some(tag => tag.name === "input" && tag.attrs.type?.toLowerCase() === "file"),
    path + " unexpected file upload");

  const available = state === "available";
  const target = available ? "candidature" : "preparation";
  assert.ok(links.includes("#" + target), path + " missing link to #" + target);
  const targets = tags.filter(tag => tag.attrs.id === target);
  assert.equal(targets.length, 1, path + " unique target for #" + target);
  assert.equal(targets[0].name, "section", path + " section for #" + target);
  assert.equal(targets[0].attrs.tabindex, "-1", path + " focusable #" + target);
  const forms = tags.filter(tag => tag.name === "form");
  assert.equal(forms.length, available ? 1 : 0, path + " career form count");
  if (!available) {
    assert.ok(!links.includes("#candidature"), path + " link to unavailable form");
    assert.ok(!tags.some(tag => tag.attrs.id === "candidature"), path + " unavailable form target");
    return;
  }

  assert.equal(forms[0].attrs.action, "/api/careers", path + " career form action");
  const form = markup.match(/<form\b[^>]*>([\s\S]*?)<\/form>/i)?.[1] || "";
  const menus = Array.from(form.matchAll(/(<select\b[^>]*>)([\s\S]*?)<\/select>/gi))
    .filter(([, tag]) => attributes(tag).name === "interest");
  assert.equal(menus.length, 1, path + " interest menu");
  const options = (menus[0][2].match(/<option\b[^>]*>/gi) || []).map(attributes);
  const selected = options.filter(option => Object.hasOwn(option, "selected"));
  assert.deepEqual(selected.map(option => option.value), [""], path + " interest starts blank");
  assertIntakeConsent(form, path);
}
