import { watchVisibleRead } from "./visible-read.mjs";
import { loadTimesheet } from "./timesheet-transport.mjs";
import { reviewEntries } from "./timesheet-review.mjs";
import { loadAgentHistory } from "./agent-history.mjs";

// React may otherwise batch a withdrawal until after the browser saves the
// page. Flush only withdrawals, after aborting the old read and its actions.
function watchPeriod(read, publish, project, environment, flush = commit => commit()) {
  const stop = watchVisibleRead(read, snapshot => {
    if (!snapshot) return flush(() => publish(null));
    const { value, signal } = snapshot;
    function denyAccess() {
      if (signal.aborted) return;
      // A refused period must not restart on a tab change or cached restore.
      stop();
      flush(() => publish({ denied: true }));
    }
    if (value?.denied) return denyAccess();
    publish(project(value, signal, denyAccess));
  }, environment);
  return stop;
}

export function watchAgentPeriod(period, publish, { doc, win, request, clock, flush } = {}) {
  if (!period) return;
  return watchPeriod(
    signal => loadAgentHistory(period, { signal, request, clock }),
    publish,
    (value, signal) => ({ value, signal }),
    { doc, win }, flush
  );
}

// Only the submitted period is repeatable. Decisions and CSV checks use
// the lifetime of the displayed result, never the replacement read.
export function watchSupervisorPeriod(period, publish, { doc, win, request, clock, flush } = {}) {
  if (!period) return;
  return watchPeriod(
    signal => loadTimesheet("supervision", period, { signal, request, clock }),
    publish,
    (value, signal, denyAccess) => {
      if (value?.status === 422) return { overflow: true };
      const entries = value?.status === 200 && reviewEntries(value.payload, period);
      return entries ? { period, entries, signal, denyAccess } : { unavailable: true };
    },
    { doc, win }, flush
  );
}
