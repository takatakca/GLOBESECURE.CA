import test from "node:test";
import assert from "node:assert/strict";
import { validServicePage } from "../lib/service-page.mjs";

const client = "/api/client/requests";
const supervisor = "/api/supervision/requests";
const first = { status: "", path: [null] };
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const page = (requests, next_after = null) => ({ requests, next_after });
const created = "2028-02-29T23:59:59.999Z";
const acknowledged = "2028-03-01T00:00:00.000Z";
const closed = "2028-03-01T00:00:01.000Z";
const row = {
  id: id(1), service: "chantiers", title: "Accès au site",
  description: "Demande fictive pour vérifier les accès.",
  status: "submitted", created_at: created, updated_at: created,
  acknowledged_at: null, closed_at: null
};

for (const [endpoint, limit] of [[client, 100], [supervisor, 200]]) {
  const entry = endpoint === client ? row : { ...row, author_sub: "fixture-author" };
  const valid = (payload, query = first) => validServicePage(payload, endpoint, query);

  test(endpoint + " checks the local reception day independently of a later decision", () => {
    const query = { ...first, day: "2028-02-29" };
    const received = { ...entry, status: "closed", created_at: "2028-03-01T04:59:59.999Z",
      updated_at: "2028-03-02T13:00:00.000Z", closed_at: "2028-03-02T13:00:00.000Z" };
    assert.equal(valid(page([received]), query), true);
    assert.equal(valid(page([{ ...received, created_at: "2028-03-01T05:00:00.000Z" }]), query), false);
    for (const day of [null, ["2028-02-29"], "2028-02-30"]) {
      assert.equal(valid(page([]), { ...first, day }), false);
    }
  });

  test(endpoint + " rejects mixed services and unrelated status results before exposing a row", () => {
    const query = { ...first, status: "submitted", service: "chantiers" };
    const different = { ...entry, id: id(2), service: "sante" };
    assert.equal(valid(page([entry, different])), true);
    assert.equal(valid(page([entry, different]), query), false);
    assert.equal(valid(page([entry]), query), true);
    assert.equal(valid(page([{ ...entry, status: "closed" }]), query), false);
    assert.equal(valid(page([]), query), true);
    for (const service of [null, ["chantiers"], "SANTE", "autre "]) {
      assert.equal(valid(page([]), { ...query, service }), false);
    }
  });

  test(endpoint + " allows a continuation only at a full page's final UUID", () => {
    const rows = Array.from({ length: limit }, (_, i) => ({ ...entry, id: id(limit - i) }));
    assert.equal(valid(page([])), true);
    assert.equal(valid(page(rows)), true);
    assert.equal(valid(page(rows, id(1))), true);
    assert.equal(valid(page(rows, id(2))), false);
    assert.equal(valid(page(rows, [id(1)])), false);
    assert.equal(valid(page(rows.slice(1), id(1))), false);
    assert.equal(valid(page([...rows, { ...entry, id: id(999) }])), false);
    const later = { status: "submitted", path: [null, id(400), id(300)] };
    assert.equal(valid(page(rows, id(1)), later), true);
    for (const repeated of [id(400), id(300), rows[1].id]) {
      assert.equal(valid(page([{ ...entry, id: repeated }, ...rows.slice(1)]), later), false);
    }
  });

  test(endpoint + " accepts ties and historical gaps but rejects reversed dates and premature milestones", () => {
    const active = { ...entry, status: "acknowledged", acknowledged_at: acknowledged, updated_at: acknowledged };
    const done = { ...active, status: "closed", closed_at: closed, updated_at: closed };
    const newer = { ...entry, id: id(2), created_at: closed, updated_at: closed };
    assert.equal(valid(page([newer, done])), true);
    assert.equal(valid(page([done, newer])), false);
    for (const item of [entry, active, done, { ...active, acknowledged_at: null },
      { ...done, acknowledged_at: null }, { ...done, acknowledged_at: null, closed_at: null }]) {
      assert.equal(valid(page([item]), { ...first, status: item.status }), true);
    }
    assert.equal(valid(page([newer, done]), { ...first, status: "submitted" }), false);
    for (const item of [{ ...entry, acknowledged_at: acknowledged }, { ...entry, closed_at: closed },
      { ...active, closed_at: closed }]) assert.equal(valid(page([item])), false);
    for (const key of ["created_at", "updated_at", "acknowledged_at", "closed_at"]) {
      for (const value of ["2028-02-30T00:00:00.000Z", "2028-03-01T00:00:00Z", "2028-03-01T00:00:00.000+00:00", 0]) {
        assert.equal(valid(page([{ ...done, [key]: value }])), false, key);
      }
    }
  });

  test(endpoint + " refuses extra fields and incomplete records", () => {
    for (const invalid of [null, [], { requests: [] }, { next_after: null }, page(null), page([null]),
      { ...page([entry]), error: "unexpected" }]) assert.equal(valid(invalid), false);
    for (const key of Object.keys(entry)) {
      const partial = { ...entry };
      delete partial[key];
      assert.equal(valid(page([partial])), false, key);
    }
    for (const key of ["tenant_id", "internal_note", "reviewer_sub", "attempt_id", "extra"]) {
      assert.equal(valid(page([{ ...entry, [key]: "synthetic" }])), false, key);
    }
    for (const change of [
      { id: "bad" }, { id: [id(1)] }, { status: "open" }, { service: "unknown" },
      { title: "abcd" }, { title: "x".repeat(141) }, { description: "x".repeat(29) },
      { description: "x".repeat(3001) }, { created_at: null }, { updated_at: null }
    ]) assert.equal(valid(page([{ ...entry, ...change }])), false, Object.keys(change)[0]);
  });
}

test("only the supervisor projection includes a nonempty author", () => {
  const named = page([{ ...row, author_sub: "fixture-author" }]);
  assert.equal(validServicePage(named, client, first), false);
  assert.equal(validServicePage(named, supervisor, first), true);
  for (const author_sub of [null, "", "  ", 42, ["fixture-author"]]) {
    assert.equal(validServicePage(page([{ ...row, author_sub }]), supervisor, first), false);
  }
  assert.equal(validServicePage(page([row]), "/api/other/requests", first), false);
});

test("UUID case cannot disguise a repeated page boundary or a duplicate row", () => {
  const key = "abcd1234-0000-4000-8000-000000000001";
  const lower = { ...row, id: key };
  const upper = { ...row, id: key.toUpperCase() };
  assert.equal(validServicePage(page([lower, upper]), client, first), false);
  assert.equal(validServicePage(page([lower]), client, { ...first, path: [null, upper.id] }), false);
  for (const path of [[], [key], [null, "invalid"], [null, key, upper.id]]) {
    assert.equal(validServicePage(page([row]), client, { ...first, path }), false);
  }
  assert.equal(validServicePage(page([]), client, { ...first, status: "all" }), false);
});

test("imported multiline descriptions and titles use database character limits", () => {
  const valid = changes => validServicePage(page([{ ...row, ...changes }]), client, first);
  assert.equal(valid({ title: "🟢".repeat(140), description: "A\n" + "🟢".repeat(2998) }), true);
  assert.equal(valid({ title: "🟢".repeat(4) }), false);
  assert.equal(valid({ description: "🟢".repeat(29) }), false);
});
