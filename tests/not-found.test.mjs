import test from "node:test";
import assert from "node:assert/strict";
import { homePath } from "../lib/home.mjs";
import { catalog, servicePath } from "../lib/service-catalog.mjs";
import { assertNotFound } from "../scripts/check-not-found.mjs";

const path = "/missing-example";
const robots = '<meta name="robots" content="noindex, follow">';
const copy = {
  fr: ["Page introuvable", "Accueil", "Services"],
  en: ["Page not found", "Home", "Services"],
  es: ["Página no encontrada", "Inicio", "Servicios"]
};

function navigation(lang) {
  const [heading, home, services] = copy[lang];
  const id = "recovery-" + lang;
  const links = [
    [homePath(lang), home], [servicePath(lang), services],
    ...catalog(lang).map(entry => [servicePath(lang, entry.key), entry.label])
  ].map(([href, text]) => '<a href="' + href + '" hreflang="' + lang + '" rel="noreferrer">' + text + '</a>');
  const nav = '<nav lang="' + lang + '" aria-labelledby="' + id + '">' +
    '<h2 id="' + id + '">' + heading + '</h2>' + links.join("") + '</nav>';
  return { nav, links };
}

const menus = ["fr", "en", "es"].map(navigation);
const html = '<html><head>' + robots + '</head><body>' +
  '<main id="contenu" tabindex="-1" data-recovery="true"><h1>404</h1>' +
  menus.map(menu => menu.nav).join("") + '</main></body></html>';

function rejects(page) {
  assert.throws(() => assertNotFound(page, path), { code: "ERR_ASSERTION" });
}

test("a noindex 404 offers all three localized routes back to the catalog", () => {
  assertNotFound(html, path);
  for (const invalid of [
    html.replace(robots, ""), html.replace("noindex", "index"),
    html.replace('id="contenu"', ""), html.replace('tabindex="-1"', 'tabindex="0"'),
    html.replace('data-recovery="true"', ""), html.replace("<h1>404</h1>", "<h1>400</h1>")
  ]) rejects(invalid);
});

test("each recovery menu is unique and labelled by its own visible heading", () => {
  for (const { nav } of menus) {
    rejects(html.replace(nav, ""));
    rejects(html.replace(nav, nav + nav));
  }
  rejects(html.replace('lang="es" aria-labelledby', 'lang="en" aria-labelledby'));
  rejects(html.replace('aria-labelledby="recovery-en"', 'aria-labelledby="recovery-fr"'));
  rejects(html.replace('id="recovery-es"', 'id="unrelated"'));
  rejects(html.replace(copy.fr[0], "  "));
});

test("each menu contains exactly eight ordered local links with language and referrer protection", () => {
  for (const { links } of menus) {
    const [home, index, first, second] = links;
    rejects(html.replace(home, ""));
    rejects(html.replace(home + index, index + home));
    rejects(html.replace(first + second, second + first));
    rejects(html.replace(first, first.replace('href="', 'href="https://example.invalid')));
    rejects(html.replace(index, index.replace('" hreflang', '?source=missing" hreflang')));
    rejects(html.replace(home, home.replace(/ hreflang="[^"]+"/, "")));
    rejects(html.replace(first, first.replace(' rel="noreferrer"', "")));
    rejects(html.replace(second, second.replace(/>[^<]+</, "> <")));
    rejects(html.replace(links.at(-1), first));
  }
});

test("recovery content excludes forms, controls and extra destinations outside the menus", () => {
  for (const extra of [
    '<form action="/api/contact"></form>', '<input type="hidden">', '<button>Retour</button>',
    '<select></select>', '<textarea></textarea>', '<a href="/contact">Contact</a>'
  ]) rejects(html.replace("</main>", extra + "</main>"));
});
