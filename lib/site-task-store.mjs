import { assignmentKey, parseSiteTaskPages, siteTaskPage, validTaskScope } from "./site-task-pages.mjs";
import { validTaskHistory } from "./site-task-history.mjs";

export class TaskError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

// The reschedule endpoint records one change in the same transaction as each
// modification. Comparing this token also catches a change later undone.
const assignmentVersion = `COALESCE((
  SELECT max(c.id) FROM gs_assignment_changes c
  WHERE c.tenant_id=a.tenant_id AND c.assignment_id=a.id
),0)`;

const currentAssignment = `a.status='scheduled' AND s.active
  AND a.site_id=t.site_id AND a.agent_sub=t.agent_sub
  AND a.starts_at=t.starts_at AND a.ends_at=t.ends_at
  AND t.assignment_version=${assignmentVersion} AND t.ends_at>now()`;

const taskFields = `t.id,t.assignment_id,t.assignment_title,t.site_label,t.starts_at,t.ends_at,
  t.title,t.instructions,t.due_at,t.version,t.status,t.proof`;

// Limit the history sent with each row, retaining the complete journal in PG.
const recentEvents = `CROSS JOIN LATERAL (
  SELECT jsonb_agg(to_jsonb(e) - 'id' - 'position' ORDER BY e.id)
           FILTER (WHERE e.position<=20) AS events,
         count(*)>20 AS events_truncated
  FROM (
    SELECT id,action,version,title,instructions,due_at,actor_sub,created_at,proof,
           row_number() OVER (ORDER BY id DESC) AS position
    FROM gs_site_task_events
    WHERE tenant_id=t.tenant_id AND task_id=t.id ORDER BY id DESC LIMIT 21
  ) e
) log`;

function checkedPage(key, rows, page) {
  // PostgreSQL counts the filtered set before OFFSET and LIMIT in the same
  // statement. Keep the bigint as text until its safe conversion is checked.
  const raw = rows.length ? rows[0].page_total : "0";
  if (typeof raw !== "string" || !/^(0|[1-9]\d{0,15})$/.test(raw) ||
      !Number.isSafeInteger(Number(raw)) || rows.some(row => row.page_total !== raw)) {
    throw new TaskError("Nombre de résultats indisponible.", 503);
  }
  const items = rows.map(({ page_total, ...item }) => item);
  const result = siteTaskPage(key, items, page, Number(raw));
  if (!result) throw new TaskError("La liste a changé. Actualisez pour revenir au début.");
  return result;
}

export async function listSiteTasks(pool, session, role, pages) {
  return (await readSiteTaskPage(pool, session, role, pages)).data;
}

export async function readSiteTaskPage(pool, session, role,
  pages = parseSiteTaskPages(new URLSearchParams(), role === "globesecure_supervisor")) {
  const { tenant, sub } = session;
  const tasksPage = pages.tasks;
  if (role === "globesecure_agent") {
    if (tasksPage.scope !== undefined) throw new TaskError("Filtre indisponible.", 400);
    const { rows } = await pool.query(`
      SELECT ${taskFields}, (count(*) OVER ())::text AS page_total,
        t.status<>'completed' AND t.due_at<now() AS overdue,
        sh.id AS shift_id, sh.started_at AS shift_started_at, sh.id IS NOT NULL AS can_act
      FROM gs_site_tasks t
      JOIN gs_assignments a ON a.tenant_id=t.tenant_id AND a.id=t.assignment_id
      JOIN gs_sites s ON s.tenant_id=t.tenant_id AND s.id=t.site_id
      LEFT JOIN gs_shifts sh ON sh.tenant_id=t.tenant_id AND sh.agent_sub=t.agent_sub
        AND t.status<>'completed' AND sh.started_at<=now() AND sh.stopped_at IS NULL
      WHERE t.tenant_id=$1 AND t.agent_sub=$2 AND t.starts_at<=now() AND ${currentAssignment}
        AND ($5::text IS NULL
          OR ($5='pending' AND t.status='pending')
          OR ($5='acknowledged' AND t.status='acknowledged')
          OR ($5='late' AND t.status<>'completed' AND t.due_at<now())
          OR ($5='done' AND t.status='completed'))
      ORDER BY (t.status='completed'),t.due_at,t.id LIMIT $3 OFFSET $4`,
      [tenant, sub, tasksPage.limit, tasksPage.offset, tasksPage.filter ?? null]);
    return { data: checkedPage("tasks", rows, tasksPage) };
  }
  if (role !== "globesecure_supervisor") throw new TaskError("Accès refusé.", 403);
  if (tasksPage.scope !== undefined && !validTaskScope(tasksPage.scope, tasksPage.filter)) {
    throw new TaskError("Affectation invalide.", 400);
  }
  // Every supervisor response includes two independently paged lists.
  // A reassignment or shift end between reads must not change the snapshot
  // (including now()) used for the tasks, counts and available actions.
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const page = await supervisorList(client, tenant, pages);
    await client.query("COMMIT");
    return page;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Keep the original failure and discard a connection whose
      // transaction state could not be restored.
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

async function supervisorList(db, tenant, pages) {
  const tasksPage = pages.tasks;
  const assignments = await db.query(`
    SELECT a.id,a.title,a.agent_sub,a.site_label,a.starts_at,a.ends_at,
           ${assignmentVersion}::text AS assignment_version, (count(*) OVER ())::text AS page_total
    FROM gs_assignments a
    JOIN gs_sites s ON s.tenant_id=a.tenant_id AND s.id=a.site_id
    WHERE a.tenant_id=$1 AND a.status='scheduled' AND a.ends_at>now() AND s.active
    ORDER BY a.starts_at,a.id LIMIT $2 OFFSET $3`, [tenant, pages.assignments.limit, pages.assignments.offset]);
  const available = checkedPage("assignments", assignments.rows, pages.assignments);
  const choice = tasksPage.scope === undefined ? null :
    available.assignments.find(item => assignmentKey(item) === tasksPage.scope);
  if (choice === undefined) throw new TaskError("Affectation modifiée ou déplacée. Actualisez la liste.");
  const values = [tenant, tasksPage.limit, tasksPage.offset, tasksPage.filter ?? null];
  if (choice) values.push(choice.id, choice.assignment_version);
  const restrict = choice ? `AND t.assignment_id=$5 AND t.assignment_version=$6::bigint AND ${currentAssignment}` : "";
  const versionField = choice ? "t.assignment_version::text AS assignment_version," : "";
  // Only the inactive supervisor list receives a reason. Describe the
  // current restriction without exposing the replacement assignee or site.
  const reasonField = tasksPage.filter === "inactive" ? "t.inactive_reason," : "";
  const tasks = await db.query(`
    WITH visible AS (
      SELECT ${taskFields},t.tenant_id,t.agent_sub,t.assignment_version,
        CASE WHEN t.ends_at<=now() THEN 'ended'
             WHEN a.status='cancelled' THEN 'cancelled'
             WHEN NOT s.active THEN 'site_inactive'
             ELSE 'changed' END AS inactive_reason,
        COALESCE(t.status<>'completed' AND ${currentAssignment},false) AS can_act
      FROM gs_site_tasks t
      JOIN gs_assignments a ON a.tenant_id=t.tenant_id AND a.id=t.assignment_id
      JOIN gs_sites s ON s.tenant_id=t.tenant_id AND s.id=t.site_id
      WHERE t.tenant_id=$1 AND t.ends_at>=now()-interval '14 days'
        ${restrict}
    ), recent AS (
      SELECT *, (count(*) OVER ())::text AS page_total FROM visible
      WHERE $4::text IS NULL
         OR ($4='open' AND can_act)
         OR ($4='overdue' AND can_act AND due_at<now())
         OR ($4='completed' AND status='completed')
         OR ($4='inactive' AND NOT can_act AND status<>'completed')
      ORDER BY can_act DESC, CASE WHEN can_act THEN due_at END, due_at DESC, id LIMIT $2 OFFSET $3
    )
    SELECT ${taskFields},t.page_total,t.agent_sub,t.can_act,t.can_act AND t.due_at<now() AS overdue,
           CASE WHEN t.can_act THEN t.ends_at ELSE t.ends_at + interval '14 days' END AS visible_until,
           ${versionField} ${reasonField} log.events,log.events_truncated
    FROM recent t ${recentEvents}
    ORDER BY t.can_act DESC, CASE WHEN t.can_act THEN t.due_at END, t.due_at DESC, t.id`,
    values);
  // Use PostgreSQL calendar days for historical rows. Only visible items
  // count, never the predecessor or the extra row used for pagination.
  const listed = checkedPage("tasks", tasks.rows, tasksPage);
  const deadlines = available.assignments.map(item => item.ends_at);
  const items = listed.tasks.map(({ visible_until, ...item }) => {
    deadlines.push(visible_until);
    return item;
  });
  const end = Math.min(...deadlines.map(date => date instanceof Date ? date.getTime() : NaN));
  return {
    data: { ...listed, tasks: items, ...available },
    visibleUntil: Number.isFinite(end) ? new Date(end).toISOString() : null
  };
}

// The unique (tenant, task, version, action) tuple resolves the boundary.
// Keep internal sequence and shift identifiers in PostgreSQL.
export async function olderTaskEvents(pool, session, role, query) {
  if (role !== "globesecure_supervisor") throw new TaskError("Accès refusé.", 403);
  const [version, action] = query.before.split(".");
  const { rows } = await pool.query(`
    SELECT t.version AS current_version, t.status AS current_status, t.agent_sub AS agent,
           jsonb_build_object('version',b.version,'action',b.action,'actor_sub',b.actor_sub,
             'title',b.title,'instructions',b.instructions,'due_at',b.due_at,
             'proof',b.proof,'created_at',b.created_at) AS anchor, log.events
    FROM gs_site_tasks t
    JOIN gs_assignments a ON a.tenant_id=t.tenant_id AND a.id=t.assignment_id
    JOIN gs_sites s ON s.tenant_id=t.tenant_id AND s.id=t.site_id
    LEFT JOIN gs_site_task_events b ON b.tenant_id=t.tenant_id AND b.task_id=t.id
      AND b.version=$3 AND b.action=$4
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(to_jsonb(e) - 'id' ORDER BY e.id DESC) AS events
      FROM (
        SELECT id,action,version,title,instructions,due_at,proof,actor_sub,created_at
        FROM gs_site_task_events
        WHERE tenant_id=t.tenant_id AND task_id=t.id AND id<b.id
        ORDER BY id DESC LIMIT 21
      ) e
    ) log
    WHERE t.tenant_id=$1 AND t.id=$2 AND t.ends_at>=now()-interval '14 days'`,
    [session.tenant, query.taskId, Number(version), action]);
  if (!rows.length) throw new TaskError("Tâche indisponible.", 404);
  const { current_version, current_status, agent, anchor, events } = rows[0];
  if (!events?.length || current_version !== query.version || current_status !== query.status) {
    throw new TaskError("Historique modifié. Actualisez les tâches.", 409);
  }
  const page = { ...query, events: events.slice(0, 20).reverse(), has_more: events.length > 20 };
  if (!validTaskHistory(page, query, { agent, anchor })) {
    throw new TaskError("Historique temporairement indisponible.", 503);
  }
  return page;
}

async function lockTask(client, session, isAgent, input) {
  const { rows } = await client.query(`
    SELECT * FROM gs_site_tasks WHERE tenant_id=$1 AND id=$2
      AND ($3::text IS NULL OR agent_sub=$3) FOR UPDATE`,
    [session.tenant, input.taskId, isAgent ? session.sub : null]);
  const task = rows[0];
  if (!task) throw new TaskError("Tâche introuvable.", 404);
  if (task.version !== input.version || task.status === "completed") {
    throw new TaskError("Tâche déjà terminée ou version remplacée. Actualisez la liste.");
  }
  // Acknowledgement changes status without bumping the version. Compare
  // after the lock so a waiting revision cannot silently undo a new read.
  if (!isAgent && task.status !== input.expectedStatus) {
    throw new TaskError("La lecture de la consigne a changé. Actualisez avant de la réviser.");
  }
  return task;
}

async function lockAssignment(client, tenant, id, expectedVersion) {
  const { rows } = await client.query(`
    SELECT * FROM gs_assignments WHERE tenant_id=$1 AND id=$2 FOR SHARE`, [tenant, id]);
  const assignment = rows[0];
  if (!assignment) throw new TaskError("Affectation introuvable.", 404);
  // Read the change log in a new statement AFTER taking the assignment lock.
  // A concurrent reschedule that just committed must be visible here.
  const current = await client.query(`
    SELECT ${assignmentVersion}::text AS version
    FROM gs_assignments a JOIN gs_sites s ON s.tenant_id=a.tenant_id AND s.id=a.site_id
    WHERE a.tenant_id=$1 AND a.id=$2 AND a.status='scheduled' AND s.active
    FOR SHARE OF s`, [tenant, id]);
  if (current.rows[0]?.version !== expectedVersion) {
    throw new TaskError("Site inactif ou affectation modifiée. Actualisez la liste.");
  }
  return assignment;
}

async function writeInstructions(client, tenant, assignment, input) {
  const fields = [tenant, input.title, input.instructions, input.dueAt];
  const { rows } = input.action === "create"
    ? await client.query(`
        INSERT INTO gs_site_tasks
          (tenant_id,title,instructions,due_at,assignment_id,assignment_version,
           assignment_title,agent_sub,site_id,site_label,starts_at,ends_at)
        SELECT $1,$2,$3,$4,a.id,$6,a.title,a.agent_sub,a.site_id,a.site_label,a.starts_at,a.ends_at
        FROM gs_assignments a WHERE a.tenant_id=$1 AND a.id=$5
          AND $4::timestamptz BETWEEN a.starts_at AND a.ends_at AND $4::timestamptz>clock_timestamp()
        RETURNING id,title,instructions,due_at,version,status,proof,assignment_id,
          assignment_version::text AS assignment_version`,
      [...fields, assignment.id, input.assignmentVersion])
    // lockTask already holds this row. A supervisor receives a millisecond
    // timestamp, so echoing it must not round an imported deadline down.
    // Check the actual value to be stored, after both locks were acquired.
    : await client.query(`
        WITH candidate AS (
          SELECT tenant_id,id,
                 CASE WHEN date_trunc('milliseconds',due_at,'UTC')=$4::timestamptz
                      THEN due_at ELSE $4::timestamptz END AS next_due
          FROM gs_site_tasks WHERE tenant_id=$1 AND id=$5
        )
        UPDATE gs_site_tasks t SET title=$2,instructions=$3,due_at=c.next_due,version=t.version+1,status='pending'
        FROM candidate c
        WHERE t.tenant_id=c.tenant_id AND t.id=c.id
          AND c.next_due BETWEEN t.starts_at AND t.ends_at
          AND c.next_due>clock_timestamp()
        RETURNING t.id,t.title,t.instructions,t.due_at,t.version,t.status,t.proof`,
      [...fields, input.taskId]);
  if (!rows.length) throw new TaskError("Choisissez une échéance future comprise dans le quart.");
  return rows[0];
}

async function recordProgress(client, session, input, task) {
  // Lock the shift shown with this task until the event and audit commit.
  // A later clock-in must never inherit a request from an earlier screen.
  const shift = await client.query(`
    SELECT id FROM gs_shifts WHERE tenant_id=$1 AND agent_sub=$2 AND id=$3
      AND stopped_at IS NULL AND started_at<=clock_timestamp() FOR SHARE`,
    [session.tenant, session.sub, input.shiftId]);
  if (shift.rowCount !== 1) throw new TaskError("Quart fermé ou modifié. Actualisez la liste et relisez la consigne.");
  const complete = input.action === "complete";
  const { rows } = await client.query(`
    UPDATE gs_site_tasks SET status=$4,proof=$5
    WHERE tenant_id=$1 AND id=$2 AND agent_sub=$3 AND status=$6
      AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()
    RETURNING id,title,instructions,due_at,version,status,proof`,
    [session.tenant, task.id, session.sub, complete ? "completed" : "acknowledged",
      complete ? input.proof : "", complete ? "acknowledged" : "pending"]);
  if (!rows.length) throw new TaskError("Horaire ou état incompatible. Actualisez la liste.");
  return { task: rows[0], shiftId: shift.rows[0].id };
}

export async function saveSiteTask(pool, session, role, input) {
  const { tenant, sub } = session;
  const isAgent = role === "globesecure_agent";
  const allowed = isAgent ? ["acknowledge", "complete"] : ["create", "revise"];
  if ((!isAgent && role !== "globesecure_supervisor") || !allowed.includes(input.action)) {
    throw new TaskError("Accès refusé.", 403);
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = input.action === "create" ? null : await lockTask(client, session, isAgent, input);
    const assignment = await lockAssignment(client, tenant,
      existing?.assignment_id ?? input.assignmentId,
      existing?.assignment_version ?? input.assignmentVersion);
    if (existing && (existing.agent_sub !== assignment.agent_sub || existing.site_id !== assignment.site_id ||
        +existing.starts_at !== +assignment.starts_at || +existing.ends_at !== +assignment.ends_at)) {
      throw new TaskError("Cette tâche se rapporte à une ancienne affectation.");
    }
    const { task, shiftId } = isAgent
      ? await recordProgress(client, session, input, existing)
      : { task: await writeInstructions(client, tenant, assignment, input), shiftId: null };
    // Read the version just written, still locked by this transaction. The
    // immutable event retains PostgreSQL precision even on an imported task.
    // Use its creation instant for the audit, not the start of the transaction.
    const audit = await client.query(`
      WITH recorded AS (
        INSERT INTO gs_site_task_events
          (tenant_id,task_id,version,actor_sub,shift_id,action,title,instructions,due_at,proof)
        SELECT tenant_id,id,version,$4::text,$5::uuid,$6::text,title,instructions,due_at,proof
        FROM gs_site_tasks
        WHERE tenant_id=$1 AND id=$2 AND version=$3 AND status=$7
        RETURNING tenant_id,actor_sub,shift_id,action,created_at
      )
      INSERT INTO gs_audit(tenant_id,actor_sub,shift_id,action,at)
      SELECT tenant_id,actor_sub,shift_id,'task.' || action,created_at FROM recorded`,
      [tenant, task.id, task.version, sub, shiftId, input.action, task.status]);
    if (audit.rowCount !== 1) throw new Error("Incomplete site task history");
    await client.query("COMMIT");
    return isAgent ? { ...task, shift_id: shiftId } : task;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
