import { watchVisibleRead } from "./visible-read.mjs";
import { loadTimesheet } from "./timesheet-transport.mjs";
import { reviewEntries } from "./timesheet-review.mjs";
import { loadAgentHistory } from "./agent-history.mjs";

// A refusal terminates this observer before notifying the UI. Neither a
// tab change nor a cached restore may silently start a new period read.
function watchPeriod(read, publish, project, environment) {
  const stop = watchVisibleRead(read, snapshot => {
    if (!snapshot) return publish(null);
    const { value, signal } = snapshot;
    function denyAccess() {
      if (signal.aborted) return;
      stop();
      publish({ denied: true });
    }
    if (value?.denied) return denyAccess();
    publish(project(value, signal, denyAccess));
  }, environment);
  return stop;
}

export function watchAgentPeriod(period, publish, { doc, win, request, clock } = {}) {
  if (!period) return;
  return watchPeriod(
    signal => loadAgentHistory(period, { signal, request, clock }),
    publish,
    (value, signal) => ({ value, signal }),
    { doc, win }
  );
}

// Only the submitted period is repeatable. Decisions and CSV checks use
// the lifetime of the displayed result, never the replacement read.
export function watchSupervisorPeriod(period, publish, { doc, win, request, clock } = {}) {
  if (!period) return;
  return watchPeriod(
    signal => loadTimesheet("supervision", period, { signal, request, clock }),
    publish,
    (value, signal, denyAccess) => {
      if (value?.status === 422) return { overflow: true };
      const entries = value?.status === 200 && reviewEntries(value.payload, period);
      return entries ? { period, entries, signal, denyAccess } : { unavailable: true };
    },
    { doc, win }
  );
}
