-- A task belongs to the assignment as it was shown to the supervisor.
-- Rescheduling does not transfer its instructions to a different person or site.
CREATE TABLE gs_site_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  assignment_id uuid NOT NULL,
  assignment_version bigint NOT NULL CHECK (assignment_version >= 0),
  assignment_title text NOT NULL,
  agent_sub text NOT NULL,
  site_id uuid NOT NULL,
  site_label text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
  instructions text NOT NULL CHECK (char_length(instructions) BETWEEN 5 AND 2000),
  due_at timestamptz NOT NULL CHECK (due_at BETWEEN starts_at AND ends_at),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','acknowledged','completed')),
  proof text NOT NULL DEFAULT '' CHECK (char_length(proof) <= 500 AND (proof = '' OR status = 'completed')),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,assignment_id) REFERENCES gs_assignments(tenant_id,id),
  FOREIGN KEY (tenant_id,site_id) REFERENCES gs_sites(tenant_id,id),
  FOREIGN KEY (tenant_id,agent_sub) REFERENCES gs_agent_roster(tenant_id,agent_sub)
);
CREATE INDEX gs_site_tasks_calendar ON gs_site_tasks(tenant_id,due_at);
CREATE INDEX gs_site_tasks_agent ON gs_site_tasks(tenant_id,agent_sub,ends_at);

-- Immutable snapshots. Acknowledgment and completion refer to the exact
-- instruction version read by the agent, including the deadline at that time.
CREATE TABLE gs_site_task_events (
  id bigserial PRIMARY KEY,
  tenant_id text NOT NULL,
  task_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  actor_sub text NOT NULL,
  shift_id uuid,
  action text NOT NULL CHECK (action IN ('create','revise','acknowledge','complete')),
  title text NOT NULL,
  instructions text NOT NULL,
  due_at timestamptz NOT NULL,
  proof text NOT NULL DEFAULT '' CHECK (proof = '' OR action = 'complete'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id,task_id,version,action),
  CHECK ((action IN ('acknowledge','complete')) = (shift_id IS NOT NULL)),
  FOREIGN KEY (tenant_id,task_id) REFERENCES gs_site_tasks(tenant_id,id),
  FOREIGN KEY (tenant_id,shift_id) REFERENCES gs_shifts(tenant_id,id)
);
CREATE INDEX gs_site_task_events_timeline ON gs_site_task_events(tenant_id,task_id,id DESC);

CREATE FUNCTION gs_reject_task_event_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Site task events are append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER gs_site_task_events_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON gs_site_task_events
  FOR EACH STATEMENT EXECUTE FUNCTION gs_reject_task_event_change();
