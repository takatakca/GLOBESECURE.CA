import test from "node:test";
import assert from "node:assert/strict";
import { readShiftStatus, canResume, shiftActions } from "../lib/shift-controls.mjs";
import { CONSENT_VERSION } from "../lib/shifts.mjs";

const active = { id: "shift-a", started_at: "2026-10-15T11:30:00Z", consent_active: true };
const status = (shift, consentVersion = CONSENT_VERSION) => readShiftStatus({ active: shift, consentVersion });

test("resuming requires the same active shift and explicit current consent", () => {
  assert.equal(canResume(status(active), active.id), true);
  assert.equal(canResume(status(active), "replaced"), false);
  assert.equal(canResume(status(null), active.id), false);
  assert.equal(canResume(status({ ...active, consent_active: false }), active.id), false);
  assert.equal(canResume(status(active, "older"), active.id), false);
  assert.equal(status(active, "older").active.id, active.id, "STOP remains available");
  assert.equal(canResume(null, active.id), false);
});

test("an incomplete read cannot masquerade as an idle shift", () => {
  for (const value of [null, {}, {active}, {consentVersion:CONSENT_VERSION},
    {active:{...active, consent_active:"false"}, consentVersion:CONSENT_VERSION},
    {active:{...active, started_at:"unknown"}, consentVersion:CONSENT_VERSION}]) {
    assert.throws(() => readShiftStatus(value), /incomplet/);
  }
});

test("STOP supersedes a consent update and ignores its late completion", () => {
  const actions = shiftActions();
  const consent = actions.begin("consent");
  assert.equal(actions.begin("consent"), null);
  assert.equal(actions.begin("resume"), null);
  const stop = actions.begin("stop");
  assert.equal(consent.aborted, true);
  assert.equal(actions.finish(consent), false);
  assert.equal(actions.begin("stop"), null);
  assert.equal(actions.finish(stop), true);
  assert.equal(actions.finish(stop), false);
});

test("cancelling a location request leaves a subsequent read independent", () => {
  const actions = shiftActions();
  const start = actions.begin("start");
  actions.cancel();
  const read = actions.begin("read");
  assert.ok(start.aborted);
  assert.equal(actions.finish(start), false);
  assert.equal(read.aborted, false);
  assert.equal(actions.finish(read), true);
});
