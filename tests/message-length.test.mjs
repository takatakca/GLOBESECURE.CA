import test from "node:test";
import assert from "node:assert/strict";
import { messageAnnouncement, messageLimits, messageProgress } from "../lib/message-length.mjs";
import { validateContact } from "../lib/contact.mjs";
import { validateCareer } from "../lib/careers.mjs";

const limits = { contact: { min: 15, max: 3000 }, careers: { min: 20, max: 2000 } };
const form = { name: "Test", email: "form@example.invalid", consent: true };

test("public forms have distinct message limits", () => {
  assert.deepEqual(messageLimits, limits);
});

for (const [kind, validate, choice] of [
  ["contact", validateContact, { service: "alarmes" }],
  ["careers", validateCareer, { interest: "supervision" }],
]) {
  const { min, max } = limits[kind];
  const progress = value => messageProgress(kind, value);
  const validateMessage = message => validate({ ...form, ...choice, message });

  test(kind + " announces threshold changes without narrating every keystroke", () => {
    const status = length => messageAnnouncement(kind, progress("x".repeat(length)));
    assert.equal(status(0), "");
    assert.equal(status(1), status(min - 1));
    assert.notEqual(status(min - 1), status(min));
    assert.equal(status(min), status(max - 101));
    assert.match(status(max - 100), /100 caractères/);
    assert.equal(status(max - 100), status(max - 21));
    assert.match(status(max - 20), /20 caractères/);
    assert.equal(status(max - 20), status(max - 1));
    assert.match(status(max), /Limite de caractères atteinte/);
    assert.match(messageAnnouncement(kind, progress(" ".repeat(max))), /Retirez des espaces/);
  });

  test(kind + " discounts outer whitespace for the minimum and counts it toward the input limit", () => {
    assert.deepEqual(progress(""), { missing: min, remaining: max });
    assert.deepEqual(progress(" \t\n "), { missing: min, remaining: max - 4 });
    assert.deepEqual(progress("  a b\n"), { missing: min - 3, remaining: max - 6 });
    const short = " " + "x".repeat(min - 1) + " ";
    assert.deepEqual(progress(short), { missing: 1, remaining: max - min - 1 });
    assert.equal(validateMessage(short).field, "message");
    const padded = " " + "x".repeat(max - 2) + " ";
    assert.deepEqual(progress(padded), { missing: 0, remaining: 0 });
    assert.equal(validateMessage(padded).data.message, padded.trim());
  });

  test(kind + " uses UTF-16 code units at both validator boundaries", () => {
    for (const [length, missing, remaining, accepted] of [
      [min - 1, 1, max - min + 1, false], [min, 0, max - min, true],
      [max - 1, 0, 1, true], [max, 0, 0, true], [max + 1, 0, 0, false],
    ]) {
      const message = "x".repeat(length - 2) + "🔒";
      assert.deepEqual(progress(message), { missing, remaining });
      const result = validateMessage(message);
      assert.equal(result.ok, accepted);
      if (accepted) assert.equal(result.data.message, message);
      else assert.equal(result.field, "message");
    }
  });

  test(kind + " progress exposes only counts, independent of the message content", () => {
    const marker = "synthetic-marker";
    const counts = progress(marker);
    assert.deepEqual(counts, progress("z".repeat(marker.length)));
    assert.deepEqual(Object.keys(counts).sort(), ["missing", "remaining"]);
    assert.ok(Object.values(counts).every(Number.isInteger));
    assert.ok(!JSON.stringify(counts).includes(marker));
  });
}
