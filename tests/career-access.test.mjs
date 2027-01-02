import test from "node:test";
import assert from "node:assert/strict";
import { assertCareerAccess } from "../scripts/check-career-access.mjs";

const path = "/carrieres";
const privacy = '<a href="/confidentialite">Confidentialité</a>';
const consent = '<input name="consent" required autoComplete="off" type="checkbox"/>';
const form = [
  '<form method="post" action="/api/careers"><fieldset disabled="">',
  '<select required name="interest"><option disabled selected="" value="">Choisir</option>',
  '<option value="agent">Agent</option></select>', consent, '</fieldset></form>'
].join("");
const available = [
  privacy, '<section data-intake="available"><a href="#candidature">Présenter ma candidature</a></section>',
  '<section tabIndex="-1" id="candidature">', form, '</section>'
].join("");
const unavailable = [
  privacy, '<section data-intake="unavailable"><a href="#preparation">Se préparer</a></section>',
  "<section id='preparation' tabindex='-1'>Préparation</section>"
].join("");

function rejects(html, state = "available") {
  assert.throws(() => assertCareerAccess(html, path, state), { code: "ERR_ASSERTION" });
}

for (const [state, html, target] of [
  ["available", available, "candidature"], ["unavailable", unavailable, "preparation"]
]) {
  test(state + " careers markup supplies one focusable section and a privacy link", () => {
    const ignored = '<script>const fragment = ' + JSON.stringify(form) + ';</script><!-- <input type="file"> -->';
    assertCareerAccess(ignored + html, path, state);
    rejects(html.replace(privacy, "<!-- " + privacy + " -->"), state);
    rejects(html.replace("data-intake", "data-other"), state);
    rejects(html.replace("#" + target, "#missing"), state);
    rejects(html.replace("-1", "0"), state);
    rejects(html + '<div id="' + target + '"></div>', state);
    for (const extra of ['<a href="tel:000">Test</a>', '<a href=" MAILTO:test@example.invalid">Test</a>',
      "<input name='cv' TYPE='FILE'/>"]) rejects(html + extra, state);
  });
}

test("unavailable intake has no form or leftover application target", () => {
  rejects(unavailable + form, "unavailable");
  rejects(unavailable + '<a href="#candidature">Test</a>', "unavailable");
  rejects(unavailable + '<section id="candidature"></section>', "unavailable");
  rejects(available, "unavailable");
});

test("available intake requires a single career form with blank interest and unchecked consent", () => {
  for (const invalid of [
    available.replace(form, ""), available + form, available.replace("/api/careers", "/api/contact"),
    available.replace('name="interest"', 'name="service"'),
    available.replace('selected=""', ""), available.replace('value=""', 'value="agent"'),
    available.replace('value="agent"', 'selected value="agent"'),
    available.replace(consent, "") + consent, available.replace("checkbox", "hidden"),
    available.replace(consent, consent + consent),
    available.replace(consent, consent + '<input type="hidden" name="consent">'),
    available.replace(consent, consent.replace("required", "aria-required")),
    available.replace('autoComplete="off"', ""), available.replace('autoComplete="off"', 'autocomplete="on"'),
    available.replace('name="consent"', 'checked name="consent"'),
    available.replace('name="consent"', 'checked="" name="consent"')
  ]) rejects(invalid);
});
