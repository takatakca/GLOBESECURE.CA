import test from "node:test";
import assert from "node:assert/strict";
import { selectPatrolPlaces } from "../lib/patrol-view.mjs";

const north = Object.freeze({
  id: "aaa00000-1111-4000-9000-111111111111", agent_sub: "agent-prive",
  assignment_id: "bbb00000-1111-4000-9000-111111111111", assignment_title: "Quart de nuit",
  checkpoint_id: "ccc00000-1111-4000-9000-111111111111",
  site_name: "Édifice   du Marché Nord", checkpoint_label: "Entre\u0301e\tprincipale"
});
const south = Object.freeze({
  site_name: "Gare de Montre\u0301al", checkpoint_label: "Accès\u00a0\u00a0sud [A+1] 50%_B"
});
const plans = Object.freeze([north, south]);

test("a place matches a contiguous substring after folding accents, case and whitespace", () => {
  for (const query of ["DIFICE DU", "  e\u0301difice\t du    marche\u0301  ", "entrée principale", "TREe  PRIN"]) {
    assert.deepEqual(selectPatrolPlaces(plans, query), [north]);
  }
  for (const query of ["Montréal", "MONTREAL", "  acces\nSUD "]) {
    assert.deepEqual(selectPatrolPlaces(plans, query), [south]);
  }
});

test("place matching cannot search private fields, join fields or skip intervening words", () => {
  for (const query of [north.agent_sub, north.id, north.assignment_id, north.checkpoint_id,
    "nuit", "nord entrée", "montréal accès", "édifice marché", "marché du", "inconnu"]) {
    assert.deepEqual(selectPatrolPlaces(plans, query), [], query);
  }
});

test("punctuation is literal even when it resembles a pattern", () => {
  for (const query of ["[", "[a+1]", "%", "_", "50%_b"]) {
    assert.deepEqual(selectPatrolPlaces(plans, query), [south]);
  }
  for (const query of [".*", "A1", "50XB", "entrée.*principale"]) {
    assert.deepEqual(selectPatrolPlaces(plans, query), []);
  }
});

test("blank text shows all places while isolated marks and non-string inputs show none", () => {
  for (const blank of ["", "  \n\t\u00a0 "]) assert.deepEqual(selectPatrolPlaces(plans, blank), plans);
  for (const query of ["\u0301", " \u0300\u0308 ", undefined, null, false, 0, ["entrée"], {}]) {
    assert.deepEqual(selectPatrolPlaces(plans, query), []);
  }
});
