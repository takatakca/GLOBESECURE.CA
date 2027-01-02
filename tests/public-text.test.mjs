import test from "node:test";
import assert from "node:assert/strict";
import { originalTextIssue } from "../lib/intake-text.mjs";
import { createSubmission } from "../lib/public-intake.mjs";

test("inspect the original value before FormData can replace a lone surrogate", () => {
  const valid = [
    { name: "message", value: "Accent de\u0301compose\u0301, 雪, 🕓 et \uFFFD" },
    { name: "city", value: "\ud800", disabled: true },
    { name: "other", value: "\ud800" }
  ];
  assert.equal(originalTextIssue(valid), null);
  for (const name of ["name", "email", "message", "organization", "city", "phone", "service", "interest", "website"]) {
    for (const value of ["private\ud800", "\udfffprivate"]) {
      const issue = originalTextIssue([...valid, { name, value }]);
      assert.equal(issue.ok, false);
      assert.equal(issue.field, name === "website" ? undefined : name);
      assert.doesNotMatch(issue.error, /private/);
    }
  }
});

for (const endpoint of ["/api/contact", "/api/careers"]) {
  test(endpoint + " keeps malformed text local and accepts a corrected message exactly once", async () => {
    const fields = new FormData();
    const contact = endpoint === "/api/contact";
    const choice = contact ? "service" : "interest";
    const optional = contact ? "organization" : "city";
    const message = "Premier paragraphe 🕓\r\n\r\nDeuxième\tà Montréal.";
    fields.set("name", "Démo 雪");
    fields.set("email", "form@example.invalid");
    fields.set("message", message);
    fields.set(choice, contact ? "sante" : "supervision");
    fields.set("consent", "on");
    const bodies = [];
    let starts = 0;
    const send = createSubmission(endpoint, (_, options) => {
      bodies.push(JSON.parse(options.body));
      return Response.json({ ok: true }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
    });
    const start = () => { starts++; };
    for (const [key, value] of [
      ["name", "private\n"], ["email", "\tform@example.invalid"],
      [optional, "private\u2028suite"], [optional, "private\u2029suite"],
      [choice, fields.get(choice) + "\r"], ["message", message + "\u0085private"],
      ["message", message + "\0private"], ["website", "\r\n"]
    ]) {
      const previous = fields.get(key);
      fields.set(key, value);
      const result = await send(fields, start);
      assert.equal(result.ok, false);
      assert.equal(result.field, key === "website" ? null : key);
      assert.doesNotMatch(result.message, /private|example\.invalid/);
      if (previous === null) fields.delete(key);
      else fields.set(key, previous);
    }
    assert.equal(starts, 0);
    assert.deepEqual(bodies, []);
    assert.deepEqual(await send(fields, start), { ok: true });
    assert.equal(starts, 1);
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].message, message);
    assert.equal(bodies[0][optional], "");
  });
}
