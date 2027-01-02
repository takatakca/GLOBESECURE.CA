import test from "node:test";
import assert from "node:assert/strict";
import { preparePatrolCsv } from "../lib/patrol-export.mjs";
import { patrolReportPath } from "../lib/patrol-period.mjs";
import { displayableReport } from "../lib/patrol-report.mjs";
import { exportPatrolReport } from "../lib/patrol-schedule.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const period = { start: "2026-11-01", end: "2026-11-01", hour: "2026-11-01T06:00:00.000Z" };
const plan = {
  id: id(1), assignment_id: id(2), checkpoint_id: id(3), assignment_title: "Quart de nuit",
  status: "scheduled", assignment_status: "scheduled", checkpoint_active: true, site_active: true,
  site_name: 'Site "Est"', checkpoint_label: "=Entrée", agent_sub: "agent-test",
  starts_at: "2026-11-01T04:00:00.000Z", ends_at: "2026-11-01T08:00:00.000Z",
  created_at: "2026-11-01T03:00:00.000Z", due_at: "2026-11-01T06:30:00.000Z",
  grace_minutes: 15, visit_at: null, display_status: "upcoming"
};
const masked = { ...plan, id: id(4), checkpoint_id: id(5), assignment_matches: false,
  agent_sub: null, display_status: "reschedule" };
const report = { period, checked_at: "2026-11-01T05:55:00.000Z", plans: [plan, masked] };
const fresh = { ...report, checked_at: "2026-11-01T06:10:00.000Z" };

async function prepare(shown, reply, expectedCalls = 1, signal = new AbortController().signal) {
  const calls = [];
  const result = await preparePatrolCsv(shown, signal, { request(url, options) {
    calls.push({ url, options });
    return typeof reply === "function" ? reply() : Response.json(reply);
  } });
  assert.equal(calls.length, expectedCalls);
  if (expectedCalls) {
    assert.equal(calls[0].url, patrolReportPath(shown.period));
    assert.equal(calls[0].options.method, "GET");
    assert.equal(calls[0].options.cache, "no-store");
  }
  return result;
}

test("one fresh JSON read preserves the selected period, filename, escaping and masked fields", async () => {
  for (const [selected, suffix] of [
    [null, "planifiees"], [{ start: "2026-10-31", end: period.end }, "2026-10-31-2026-11-01"],
    [period, "2026-11-01T06Z"]
  ]) {
    const current = { ...fresh, period: selected };
    const result = await prepare({ ...report, period: selected }, current);
    assert.deepEqual(result, { csv: exportPatrolReport(current.plans), filename: "globesecure-rondes-" + suffix + ".csv" });
    const line = result.csv.split("\r\n")[2];
    assert.equal(line, '"Site ""Est""","\'=Entrée","Quart de nuit","","' + plan.due_at + '","15","reschedule",""');
  }
});

test("a second export may not regress behind an already verified download", async () => {
  const verified = [];
  function read(reply) {
    return preparePatrolCsv(report, new AbortController().signal, {
      request: () => Response.json(reply),
      minimumCheckedAt: verified.at(-1),
      onVerified: instant => verified.push(instant),
    });
  }
  assert.ok((await read(fresh)).csv);
  assert.equal(await read({ ...fresh, checked_at: "2026-11-01T06:09:59.999Z" }), null);
  assert.equal(await read({ ...fresh, period: null }), null);
  assert.deepEqual(verified, [fresh.checked_at]);
  const changed = { ...fresh, plans: [], checked_at: "2026-11-01T06:11:00.000Z" };
  assert.deepEqual(await read(changed), { changed: true });
  assert.deepEqual(verified, [fresh.checked_at, changed.checked_at]);
  assert.equal(await read(fresh), null);
});

test("any valid change requires review, including order and fields absent from the CSV", async () => {
  for (const changes of [
    { plans: [masked, plan] }, { plans: [plan] }, { plans: [...report.plans, { ...plan, id: id(6) }] },
    { plans: [{ ...plan, assignment_matches: true }, masked] },
    { plans: [{ ...plan, assignment_id: id(7) }, masked] },
    { plans: [{ ...plan, agent_sub: "other-agent" }, masked] },
    { checked_at: "2026-11-01T06:20:00.000Z", plans: [{ ...plan, display_status: "due" }, masked] }
  ]) {
    const current = { ...fresh, ...changes };
    assert.ok(displayableReport(current, period));
    assert.deepEqual(await prepare(report, current), { changed: true });
  }
});

test("the 200th row is checked and overflow never returns a partial file", async () => {
  const plans = Array.from({ length: 200 }, (_, n) => ({ ...plan, id: id(100 + n), checkpoint_id: id(500 + n) }));
  const full = { ...report, plans };
  assert.equal((await prepare(full, { ...fresh, plans })).csv, exportPatrolReport(plans));
  const changed = [...plans.slice(0, -1), { ...plans.at(-1), checkpoint_label: "Sortie" }];
  assert.deepEqual(await prepare(full, { ...fresh, plans: changed }), { changed: true });
  const oversized = { ...fresh, plans: [...plans, plan] };
  assert.equal(await prepare(full, oversized), null);
  assert.equal(await prepare(oversized, fresh, 0), null);
  assert.deepEqual(await prepare(full, () => new Response(null, { status: 422 })), { overflow: true });
});

test("older, mismatched, incomplete and refused reads release no data", async () => {
  const exposed = { ...fresh, plans: [{ ...masked, agent_sub: "unexpected" }] };
  assert.equal(await prepare(exposed, fresh, 0), null);
  for (const reply of [
    exposed, { ...fresh, checked_at: "2026-11-01T05:54:59.999Z" }, { ...fresh, period: null },
    { ...fresh, period: { start: period.start, end: period.end } }, { ...fresh, plans: [plan, plan] },
    () => Response.json(fresh, { status: 206 }), () => Response.json(fresh, { status: 403 }),
    () => Response.json(fresh, { headers: { "Content-Range": "items 0-1/4" } }),
    () => new Response(JSON.stringify(fresh), { headers: { "Content-Type": "text/plain" } }),
    () => new Response("{"), () => Promise.reject(new Error("unavailable"))
  ]) assert.equal(await prepare(report, reply), null);
});

test("cancellation and deadline stop a stalled read even if a valid reply arrives late", async () => {
  assert.equal(await prepare(report, fresh, 0, AbortSignal.abort()), null);
  for (const cancel of [true, false]) {
    const owner = new AbortController(), late = Promise.withResolvers();
    let expire, transport, calls = 0;
    const clock = {
      setTimeout(fn, ms) { expire = fn; return ms; },
      clearTimeout(key) { assert.equal(key, 15000); expire = null; }
    };
    const result = preparePatrolCsv(report, owner.signal, { clock, request(_, options) {
      calls++;
      transport = options.signal;
      return late.promise;
    } });
    if (cancel) owner.abort();
    else expire();
    assert.equal(await result, null);
    assert.equal(transport.aborted, true);
    assert.equal(expire, null);
    late.resolve(Response.json(fresh));
    await Promise.resolve();
    assert.equal(calls, 1);
  }
});
