import { watchVisibleRead } from "./visible-read.mjs";
import { loadTimesheet } from "./timesheet-transport.mjs";
import { reviewEntries } from "./timesheet-review.mjs";

// Only the submitted period is repeatable. Decisions and CSV checks use
// the lifetime of the displayed result, never the replacement read.
export function watchSupervisorPeriod(period, publish, { doc, win, request, clock } = {}) {
  if (!period) return;
  return watchVisibleRead(
    signal => loadTimesheet("supervision", period, { signal, request, clock }),
    snapshot => {
      if (!snapshot) return publish(null);
      const { signal, value } = snapshot;
      if (value?.status === 422) return publish({ overflow: true });
      const entries = value?.status === 200 && reviewEntries(value.payload, period);
      publish(entries ? { period, entries, signal } : { unavailable: true });
    },
    { doc, win }
  );
}
