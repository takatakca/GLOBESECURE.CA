import test from "node:test";
import assert from "node:assert/strict";
import { matchesAssignmentReceipt, requestedAssignmentEdit, saveAssignment } from "../lib/assignment-receipt.mjs";

const now = Date.parse("2026-10-31T12:00:00.000Z");
const siteName = "Site test";
const id = "123e4567-e89b-42d3-a456-426614174001";
const create = {
  agentSub: "agent-test", title: " Quart de nuit  ", siteId: "123e4567-e89b-42d3-a456-426614174002",
  startsAt: "2026-11-01T01:30:12.345-04:00", endsAt: "2026-11-01T01:30:12.346-05:00",
};
const edit = { ...create, assignmentId: id, expectedRevision: "9007199254740993" };
const assignment = {
  id, agent_sub: "agent-test", title: "Quart de nuit", site_id: create.siteId, site_label: siteName,
  starts_at: "2026-11-01T05:30:12.345Z", ends_at: "2026-11-01T06:30:12.346Z", status: "scheduled",
};
const matches = (input, status, body = { assignment }) => matchesAssignmentReceipt(input, siteName, status, body, now);

test("the comparison captures only the normalized edit and the selected site at the submission instant", () => {
  const input = { ...edit, assignmentId: id.toUpperCase(), siteId: create.siteId.toUpperCase(),
    tenant_id: "ignored", siteLabel: "untrusted", unrelated: "ignored" };
  const submittedAt = Date.parse(assignment.starts_at) + 300000;
  const snapshot = requestedAssignmentEdit(input, siteName, submittedAt);
  assert.deepEqual(snapshot, { ...assignment, revision: edit.expectedRevision });
  assert.equal(requestedAssignmentEdit(input, siteName, submittedAt + 1), null);
  input.title = "Autre titre";
  input.expectedRevision = "0";
  assert.equal(snapshot.title, assignment.title);
  assert.equal(snapshot.revision, edit.expectedRevision);
  for (const invalid of [create, null, { ...edit, expectedRevision: "01" }, { ...edit, siteId: "" },
    { ...edit, startsAt: edit.endsAt }, { ...edit, agentSub: " agent-test" }]) {
    assert.equal(requestedAssignmentEdit(invalid, siteName, now), null);
  }
  assert.equal(requestedAssignmentEdit(edit, "", now), null);
  assert.equal(requestedAssignmentEdit(edit, siteName, NaN), null);
});

test("the form sends the normalized instants and exact revision once without a client site label", async () => {
  for (const [input, status, suffix] of [[create, 201, ""], [edit, 200, "/reschedule"]]) {
    const sent = [];
    const request = async (url, options) => {
      sent.push([url, options]);
      return { status, json: async () => ({ assignment }) };
    };
    const draft = { ...input, siteLabel: "ignored", unrelated: "not sent" };
    const result = await saveAssignment(draft, siteName, new AbortController().signal, { now, request });
    assert.equal(result, "saved");
    assert.equal(sent.length, 1);
    const [[url, options]] = sent;
    assert.equal(url, "/api/supervision/assignments" + suffix);
    assert.equal(options.method, "POST");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.redirect, "error");
    assert.equal(options.mode, "same-origin");
    assert.equal(options.cache, "no-store");
    assert.deepEqual(JSON.parse(options.body), {
      ...input, title: assignment.title, startsAt: assignment.starts_at, endsAt: assignment.ends_at,
    });
  }
});

test("a refusal, a conflict and an uncertain receipt have separate outcomes", async () => {
  const reply = (status, body) => ({ status, json: async () => body });
  for (const [response, expected] of [
    [reply(403, { error: "ignored" }), "denied"], [reply(404, {}), "missing"],
    [reply(400, {}), "invalid"], [reply(409, { error: "ignored" }), "conflict"],
    [reply(409, { code: "STALE_ASSIGNMENT" }), "stale"],
    [reply(200, { assignment: { ...assignment, agent_sub: "other" } }), "uncertain"],
    [reply(201, { assignment }), "uncertain"], [reply(503, { error: "ignored" }), "uncertain"],
    [{ ...reply(200, { assignment }), redirected: true }, "uncertain"],
    [{ status: 200, json() { throw new SyntaxError(); } }, "uncertain"],
  ]) {
    const request = async () => response;
    assert.equal(await saveAssignment(edit, siteName, new AbortController().signal, { request, now }), expected);
  }
  const owner = new AbortController();
  let calls = 0;
  const request = async () => { calls++; throw new Error(); };
  assert.equal(await saveAssignment({ ...edit, expectedRevision: 0 }, siteName, owner.signal, { request, now }), "invalid");
  owner.abort();
  assert.equal(await saveAssignment(edit, siteName, owner.signal, { request, now }), "aborted");
  assert.equal(calls, 0);
});

test("only a reschedule conflict can report a started assignment, without replaying the POST", async () => {
  const started = { code: "ASSIGNMENT_STARTED", error: "Quart déjà commencé." };
  for (const [input, status, body, expected] of [
    [edit, 409, started, "started"],
    [create, 409, started, "conflict"],
    [edit, 409, { code: "STALE_ASSIGNMENT", error: "Quart modifié." }, "stale"],
    [edit, 409, { error: "Cet agent possède déjà un quart sur la période indiquée." }, "conflict"],
    [edit, 409, { error: started.error }, "conflict"],
    [edit, 400, started, "invalid"],
    [edit, 403, started, "denied"],
    [edit, 404, started, "missing"],
    [edit, 200, started, "uncertain"],
    [edit, 503, started, "uncertain"],
  ]) {
    let calls = 0;
    const request = async () => {
      calls++;
      return { status, json: async () => body };
    };
    const outcome = await saveAssignment(input, siteName, new AbortController().signal, { request, now });
    assert.equal(outcome, expected);
    assert.equal(calls, 1);
  }
});

for (const stage of ["headers", "body"]) {
  for (const reason of ["deadline", "unmount"]) {
    test(reason + " while waiting for " + stage + " cannot clear the draft or replay the POST", async () => {
      const owner = new AbortController();
      let timer, delay, calls = 0;
      const clock = {
        setTimeout(fn, ms) { timer = fn; delay = ms; return fn; },
        clearTimeout() { timer = null; },
      };
      const waiting = Promise.withResolvers();
      const started = Promise.withResolvers();
      const request = async (_url, { signal }) => {
        calls++;
        if (stage === "headers") {
          started.resolve(signal);
          return waiting.promise;
        }
        return { status: 200, json() { started.resolve(signal); return waiting.promise; } };
      };
      const outcome = saveAssignment(edit, siteName, owner.signal, { request, clock, now });
      const transport = await started.promise;
      assert.equal(delay, 15000);
      if (reason === "deadline") timer();
      else owner.abort();
      const expected = reason === "deadline" ? "uncertain" : "aborted";
      assert.equal(await outcome, expected);
      assert.equal(transport.aborted, true);
      assert.equal(timer, null);
      waiting.resolve(stage === "headers" ? { status: 200, json: async () => ({ assignment }) } : { assignment });
      assert.equal(await outcome, expected);
      assert.equal(calls, 1);
    });
  }
}

test("a creation and an edit have distinct success statuses and edits bind the assignment ID", () => {
  assert.equal(matches(create, 201), true);
  assert.equal(matches({ ...create, agentSub: " agent-test " }, 201), false, "never change the selected identity");
  assert.equal(matches(edit, 200), true);
  assert.equal(matches({ ...edit, expectedRevision: "0" }, 200), true);
  assert.equal(matches(create, 200), false);
  assert.equal(matches(edit, 201), false);
  assert.equal(matches(edit, 200, { assignment: { ...assignment, id: create.siteId } }), false);
  assert.equal(matches({ ...create, assignmentId: id }, 200), false);
  for (const expectedRevision of [undefined, null, 0, "01", "9223372036854775808"]) {
    assert.equal(matches({ ...edit, expectedRevision }, 200), false);
  }
});

for (const [input, status] of [[create, 201], [edit, 200]]) {
  test(status + " requires the selected site, normalized fields and both exact autumn instants", () => {
    assert.equal(matchesAssignmentReceipt(input, "Autre site", status, { assignment }, now), false);
    const unlinked = { ...input, siteId: null, siteLabel: siteName };
    assert.equal(matches(unlinked, status, { assignment: { ...assignment, site_id: null } }), false);
    for (const change of [
      { id: "invalid" }, { agent_sub: "other" }, { title: "Autre quart" }, { status: "cancelled" },
      { site_id: id }, { site_label: "Autre site" }, { starts_at: "2026-11-01T06:30:12.345Z" },
      { starts_at: "2026-11-01T05:30:12.344Z" }, { ends_at: "2026-11-01T06:30:12.347Z" },
      { starts_at: input.startsAt }, { ends_at: "2026-11-31T06:30:12.346Z" }, { tenant_id: "private" },
    ]) assert.equal(matches(input, status, { assignment: { ...assignment, ...change } }), false);
  });

  test(status + " rejects incomplete, contradictory and unrelated replies", () => {
    assert.equal(matches(input, 409), false);
    for (const body of [null, [], {}, { assignment: null }, { assignment: [assignment] }, { assignment, error: "conflict" }]) {
      assert.equal(matches(input, status, body), false);
    }
    for (const key of Object.keys(assignment)) {
      const partial = { ...assignment };
      delete partial[key];
      assert.equal(matches(input, status, { assignment: partial }), false, key);
    }
  });

  test(status + " cannot confirm a time that silently rolled into the next calendar day", () => {
    const invalid = { ...input, startsAt: "2026-10-31T24:00:00-04:00" };
    const reply = { assignment: { ...assignment, starts_at: "2026-11-01T04:00:00.000Z" } };
    assert.equal(matches(invalid, status, reply), false);
    assert.equal(matches({ ...input, startsAt: "2026-11-01T00:00:00-04:00" }, status, reply), true);
  });
}
