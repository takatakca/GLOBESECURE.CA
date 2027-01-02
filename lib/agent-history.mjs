import { consistentShiftHours, timesheetEntries } from "./timesheets.mjs";
import { loadTimesheet } from "./timesheet-transport.mjs";
import { splitReviewPeriod } from "./timesheet-review.mjs";

const fields = ["id", "started_at", "stopped_at", "hours", "review_status"];
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const exact = (value, keys) => !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

// Do not paginate a partial or supervisor-specific response. The API rounds
// hours to hundredths, while the timestamps lose sub-millisecond precision.
export function agentHistoryEntries(payload, period) {
  if (!exact(payload, ["period", "entries"]) || !exact(payload.period, ["start", "end"])) return null;
  const entries = timesheetEntries(payload, period, 500);
  if (!entries) return null;
  let previous = Infinity;
  for (const row of entries) {
    if (!exact(row, fields) || !id.test(row.id)) return null;
    const start = Date.parse(row.started_at);
    if (start > previous || !consistentShiftHours(row)) return null;
    previous = start;
  }
  return entries;
}

// A second overflow replaces only the selected range. Other ranges stay
// selectable without issuing any additional requests.
export function shorterPeriods(ranges, period, now = Date.now()) {
  const halves = splitReviewPeriod(period, now);
  if (!halves.length) return ranges;
  const index = ranges.findIndex(range => range.start === period.start && range.until === period.until);
  return index < 0 ? halves : [...ranges.slice(0, index), ...halves, ...ranges.slice(index + 1)];
}

const failure = () => ({ error: "Historique indisponible ou incomplet. Réessayez la consultation." });

export async function loadAgentHistory(period, options = {}) {
  const response = await loadTimesheet("agent", period, options);
  if (options.signal?.aborted) return null;
  if (!response) return failure();
  if (response.denied) return { denied: true };
  if (response.timeout) return { error: "La consultation tarde à répondre. Réessayez la consultation." };
  if (response.status === 422) {
    const single = period.startDay === period.endDay;
    return {
      split: !single,
      error: single ? "Plus de 500 quarts sur cette journée UTC. Aucun historique partiel n’est affiché."
        : "Plus de 500 quarts. Choisissez une période plus courte, puis affichez vos heures."
    };
  }
  if (response.status !== 200) return failure();
  const entries = agentHistoryEntries(response.payload, period);
  return entries ? { entries } : failure();
}
