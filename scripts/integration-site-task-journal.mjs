// Invoked only by the guarded disposable-database integration suite.
// All fault injection is transaction-local and confined to temporary tables.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { recordTaskJournal } from "../lib/site-task-journal.mjs";

export async function verifySiteTaskJournal(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      SET LOCAL search_path TO pg_temp,pg_catalog;
      CREATE TEMP TABLE gs_site_tasks (
        tenant_id text,id uuid PRIMARY KEY,version integer,status text,title text,
        instructions text,due_at timestamptz,proof text);
      CREATE TEMP TABLE gs_site_task_events (
        tenant_id text,task_id uuid,version integer,actor_sub text,shift_id uuid,action text,
        title text,instructions text,due_at timestamptz,proof text,created_at timestamptz);
      CREATE TEMP TABLE gs_audit (tenant_id text,actor_sub text,shift_id uuid,action text,at timestamptz);
      CREATE FUNCTION pg_temp.change_journal() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        CASE TG_ARGV[0]
          WHEN 'skip' THEN RETURN NULL;
          WHEN 'actor' THEN NEW.actor_sub := 'wrong-actor';
          WHEN 'tenant' THEN NEW.tenant_id := 'wrong-tenant';
          WHEN 'action' THEN NEW.action := 'wrong-action';
          WHEN 'shift' THEN NEW.shift_id := CASE WHEN NEW.shift_id IS NULL THEN gen_random_uuid() ELSE NULL END;
          WHEN 'task' THEN NEW.task_id := gen_random_uuid();
          WHEN 'version' THEN NEW.version := NEW.version + 1;
          WHEN 'title' THEN NEW.title := 'Autre titre';
          WHEN 'instructions' THEN NEW.instructions := 'Autre consigne';
          WHEN 'proof' THEN NEW.proof := 'Autre preuve';
          WHEN 'deadline' THEN NEW.due_at := NEW.due_at + interval '1 microsecond';
          WHEN 'event' THEN NEW.created_at := NEW.created_at + interval '1 microsecond';
          WHEN 'audit' THEN NEW.at := NEW.at + interval '1 microsecond';
        END CASE;
        RETURN NEW;
      END; $$`);

    const tenant = "journal-fixture";
    const shift = randomUUID();
    const common = ["skip", "actor", "tenant", "action", "shift"];
    for (const [action, status, shiftId] of [
      ["create", "pending", null], ["revise", "pending", null],
      ["acknowledge", "acknowledged", shift], ["complete", "completed", shift]
    ]) {
      const session = { tenant, sub: shiftId ? "agent" : "supervisor" };
      const { rows: [task] } = await client.query(`
        INSERT INTO pg_temp.gs_site_tasks VALUES
          ($1,$2,$3,$4,'Portail','Vérifier la porte.','2028-01-01T15:00:00.123456Z',$5)
        RETURNING id,version,status,title,instructions,due_at,proof`,
        [tenant, randomUUID(), action === "create" ? 1 : 2, status, action === "complete" ? "Fermé" : ""]);
      const write = row => recordTaskJournal(client, session, row, shiftId, action);
      for (const patch of [{ title: "Erreur" }, { version: 3 }, { due_at: new Date(+task.due_at + 1) }]) {
        await assert.rejects(write({ ...task, ...patch }), /Incomplete site task history/);
      }
      for (const [table, faults] of [
        ["gs_site_task_events", [...common, "task", "version", "title", "instructions", "proof", "deadline", "event"]],
        ["gs_audit", [...common, "audit"]]
      ]) {
        for (const fault of faults) {
          await client.query("SAVEPOINT before_fault");
          await client.query(`CREATE TRIGGER change_row BEFORE INSERT ON pg_temp.${table}
            FOR EACH ROW EXECUTE FUNCTION pg_temp.change_journal('${fault}')`);
          await assert.rejects(write(task), /Incomplete site task history/, action + " " + table + " " + fault);
          await client.query("SELECT 1"); // A SQL error is not a successful mismatch check.
          await client.query("ROLLBACK TO SAVEPOINT before_fault");
          await client.query("RELEASE SAVEPOINT before_fault");
        }
      }
      await write(task);
    }
    const { rows } = await client.query(`
      SELECT (SELECT count(*)::int FROM pg_temp.gs_site_task_events) AS events,
             (SELECT count(*)::int FROM pg_temp.gs_audit) AS audits, count(*)::int AS matched
      FROM pg_temp.gs_site_tasks t JOIN pg_temp.gs_site_task_events e
        ON t.id=e.task_id AND t.tenant_id=e.tenant_id AND t.version=e.version AND t.due_at=e.due_at
        AND t.title=e.title AND t.instructions=e.instructions AND t.proof=e.proof
      JOIN pg_temp.gs_audit a ON a.at=e.created_at AND a.actor_sub=e.actor_sub
        AND a.tenant_id=e.tenant_id AND a.shift_id IS NOT DISTINCT FROM e.shift_id AND a.action='task.'||e.action`);
    assert.deepEqual(rows, [{ events: 4, audits: 4, matched: 4 }]);
  } finally {
    try { await client.query("ROLLBACK"); } finally { client.release(); }
  }
}
