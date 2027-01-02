import test from "node:test";
import assert from "node:assert/strict";
import { clientReceiptCard } from "../lib/service-finder.mjs";

const id = "123e4567-e89b-82d3-a456-426614174000";
const other = "123e4567-e89b-42d3-a456-426614174001";
const createdAt = "2028-03-01T04:59:59.999Z";
const acknowledged = "2028-03-01T05:00:00.000Z";
const closed = "2028-03-02T06:00:00.123Z";
const marker = Object.freeze({ id, createdAt });
const row = Object.freeze({
  id, service: "chantiers", title: "Accès au site", description: "Demande fictive pour vérifier les accès.",
  status: "submitted", created_at: createdAt, updated_at: createdAt, acknowledged_at: null, closed_at: null
});
const query = { status: "", service: "", day: "", path: [null] };
const view = (requests, scope = query, signal = new AbortController().signal) =>
  ({ query: scope, signal, page: { requests, next_after: null } });

test("the receipt identifies the exact request among identical titles and returns only its current state", () => {
  const owner = new AbortController();
  const previous = view([{ ...row, id: other }, row], query, owner.signal);
  assert.deepEqual(clientReceiptCard(marker, query, previous),
    { index: 1, id, status: "submitted", updatedAt: createdAt });
  owner.abort();
  const current = view([{ ...row, status: "acknowledged", acknowledged_at: acknowledged, updated_at: acknowledged }]);
  assert.equal(clientReceiptCard(marker, query, previous), null);
  assert.deepEqual(clientReceiptCard(marker, query, current),
    { index: 0, id, status: "acknowledged", updatedAt: acknowledged });
});

test("a later filtered page uses the Montréal creation day even after closure", () => {
  const scope = { path: [null, other], service: row.service, status: "closed", day: "2028-02-29" };
  const rows = [{ ...row, status: "closed", acknowledged_at: acknowledged, closed_at: closed, updated_at: closed }];
  assert.deepEqual(clientReceiptCard(marker, scope, view(rows, scope)), { index: 0, id, status: "closed", updatedAt: closed });
  for (const change of [{ status: "submitted" }, { service: "alarmes" }, { day: "2028-03-01" },
    { day: "2028-02-30" }, { path: [null, id] }, { path: [] }]) {
    const wrong = { ...scope, ...change };
    assert.equal(clientReceiptCard(marker, wrong, view(rows, wrong)), null);
  }
});

test("only an exact two-field marker with the original reference and UTC creation instant can match", () => {
  const current = view([row]);
  for (const invalid of [null, {}, { id }, { createdAt }, { ...marker, title: row.title },
    { id: other, createdAt }, { id: id.toUpperCase(), createdAt }, { id: [id], createdAt },
    { id, createdAt: "2028-03-01T04:59:59.998Z" }, { id, createdAt: "2028-02-29T23:59:59.999-05:00" }]) {
    assert.equal(clientReceiptCard(invalid, query, current), null);
  }
});

test("an inactive or malformed client page cannot reveal even a matching card", () => {
  const current = view([row]);
  for (const invalid of [null, view([]), view([{ ...row, id: other }]), view([row], { ...query }),
    { ...current, signal: null }, { ...current, error: "offline" }, { ...current, denied: true },
    { ...current, page: null }, { ...current, page: { ...current.page, internal: true } },
    view([{ ...row, author_sub: "fixture" }]), view([row, { ...row, id: id.toUpperCase() }]),
    view([row, { ...row, id: other, updated_at: "invalid" }])]) {
    assert.equal(clientReceiptCard(marker, query, invalid), null);
  }
});
