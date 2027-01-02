import test from "node:test";
import assert from "node:assert/strict";
import { fieldLimits, fieldTooLong } from "../lib/intake-fields.mjs";
import { validateContact } from "../lib/contact.mjs";
import { validateCareer } from "../lib/careers.mjs";
import { createSubmission } from "../lib/public-intake.mjs";

const limits = { name: 100, email: 254, organization: 120, phone: 35, city: 120 };
const marker = "private-test";
// Cutting off the final domain suffix would leave a different, valid address.
const email = marker.padEnd(64, "x") + "@" +
  ["a".repeat(60), "b".repeat(60), "c".repeat(54), "example.test"].join(".");

test("field limits count trimmed UTF-16 units without slicing a pasted character", () => {
  assert.deepEqual(fieldLimits, limits);
  for (const [name, max] of Object.entries(limits)) {
    const prefix = "x".repeat(max - 2);
    assert.equal(fieldTooLong(name, " ".repeat(max + 1)), false);
    assert.equal(fieldTooLong(name, "  " + prefix + "🔒  "), false);
    assert.equal(fieldTooLong(name, "  " + prefix + " 🔒  "), true);
  }
});

for (const [endpoint, validate, choice, names] of [
  ["/api/contact", validateContact, { service: "sante" }, ["name", "email", "organization", "phone"]],
  ["/api/careers", validateCareer, { interest: "agent" }, ["name", "email", "city"]]
]) {
  const base = {
    ...choice, name: "Formulaire test", email: "form@example.test",
    message: "Texte fictif pour un essai local.", consent: true
  };

  for (const name of names) {
    test(endpoint + " rejects the full oversized " + name + " until explicitly corrected", async () => {
      const exact = name === "email" ? email : marker.padEnd(limits[name] - 2, "x") + "🔒";
      assert.equal(exact.length, limits[name]);
      const fields = new FormData();
      for (const [key, value] of Object.entries(base)) fields.set(key, value === true ? "on" : value);
      const requests = [];
      const send = createSubmission(endpoint, (path, { body }) => {
        requests.push({ path, data: JSON.parse(body) });
        return Response.json({ ok: true }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
      });
      for (const suffix of ["x", name === "email" ? ".invalid" : "-extra-pasted-text"]) {
        const full = exact + suffix;
        assert.equal(fieldTooLong(name, full), true);
        const invalid = validate({ ...base, [name]: full });
        assert.equal(invalid.ok, false);
        assert.equal(invalid.field, name);
        assert.ok(!JSON.stringify(invalid).includes(marker));
        fields.set(name, full);
        const refusal = await send(fields, assert.fail);
        assert.deepEqual(refusal, { ok: false, field: name, message: invalid.error });
        assert.equal(fields.get(name), full);
        assert.equal(requests.length, 0);
      }

      const padded = "  " + exact + "  ";
      const corrected = validate({ ...base, [name]: padded });
      assert.equal(corrected.ok, true);
      assert.equal(corrected.data[name], exact);
      fields.set(name, padded);
      assert.deepEqual(await send(fields), { ok: true });
      assert.deepEqual(requests, [{ path: endpoint, data: { ...corrected.data, consent: true } }]);
    });
  }
}
