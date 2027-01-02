import test from "node:test";
import assert from "node:assert/strict";
import { findServiceCards } from "../lib/service-finder.mjs";

const id = n => "123e4567-e89b-82d3-a456-" + String(n).padStart(12, "0");
const card = (n, title) => Object.freeze({ id: id(n), title });

test("title matches use a contiguous literal phrase and retain page order", () => {
  const rows = Object.freeze([
    card(9, "Visite à Montréal   Est [A+]"),
    card(1, "Montréal secteur est"),
    card(4, "MONTRE\u0301AL\tEST [A+]"),
    card(3, "Est de Montréal")
  ]);
  assert.deepEqual(findServiceCards(rows, "  montreal \n  Ést  "), [0, 2]);
  assert.deepEqual(findServiceCards(rows, "re\u0301al est"), [0, 2]);
  assert.deepEqual(findServiceCards(rows, "[A+]"), [0, 2]);
  for (const term of ["", " \t\n", " \u0301\u0300 ", ".*", "autre secteur"]) {
    assert.deepEqual(findServiceCards(rows, term), []);
  }
  assert.deepEqual(findServiceCards([], "montréal"), []);
});

test("a complete UUID only selects that reference, never a title mentioning it", () => {
  const rows = [card(1, "Référence " + id(2)), card(2, "Quart de nuit"), card(3, id(4))];
  assert.deepEqual(findServiceCards(rows, id(2).toUpperCase()), [1]);
  assert.deepEqual(findServiceCards(rows, id(4)), []);
  assert.deepEqual(findServiceCards([rows[1]], id(2).slice(0, -1)), []);
});

test("private fields never contribute a search match", () => {
  const rows = [{ ...card(1, "Accès au site"), description: "Local confidentiel", author_sub: "auteur-fictif" }];
  assert.deepEqual(findServiceCards(rows, "confidentiel"), []);
  assert.deepEqual(findServiceCards(rows, "auteur-fictif"), []);
});

test("both page sizes include the last card and neither input nor indices are reordered", () => {
  for (const size of [100, 200]) {
    const rows = Object.freeze(Array.from({ length: size }, (_, i) =>
      card(size - i, i === 0 || i === size - 1 ? "Porte sud" : "Porte nord")));
    assert.deepEqual(findServiceCards(rows, "sud"), [0, size - 1]);
    assert.deepEqual(findServiceCards(rows, id(1)), [size - 1]);
    if (size === 200) assert.equal(findServiceCards([...rows, card(201, "Entrée")], "sud"), null);
  }
});

test("the raw search term is bounded in UTF-16 units", () => {
  const limit = "🔎".repeat(140);
  const rows = [card(1, limit)];
  assert.deepEqual(findServiceCards(rows, limit), [0]);
  for (const value of [limit + "a", null, undefined, 3, ["titre"], {}]) {
    assert.equal(findServiceCards(rows, value), null);
  }
});

test("a matching first card cannot hide a malformed or duplicate reference later in the page", () => {
  const first = card(1, "Salle principale");
  for (const rows of [null, {}, "cards"]) assert.equal(findServiceCards(rows, "salle"), null);
  for (const bad of [null, {}, { id: id(2) }, { title: "Autre salle" }, card(2, " \t "), card(2, 1),
    { id: "invalid", title: "Entrée" }, { id: [id(2)], title: "Entrée" },
    { id: id(1).toUpperCase(), title: "Entrée" }]) {
    assert.equal(findServiceCards([first, bad], "principale"), null);
    assert.equal(findServiceCards([first, bad], first.id), null);
  }
});
