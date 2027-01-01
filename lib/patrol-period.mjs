const reportPath = "/api/supervision/patrol/schedule";

function calendarDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  // Date.parse rolls some impossible dates into the following month.
  const instant = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

function validPeriod(start, end) {
  return calendarDay(start) && calendarDay(end) && start <= end;
}

export function parsePatrolReportQuery(params) {
  if (!(params instanceof URLSearchParams)) return null;
  const seen = new Set();
  for (const key of params.keys()) {
    if (!["start", "end", "format"].includes(key) || seen.has(key)) return null;
    seen.add(key);
  }
  const format = params.get("format") ?? "json";
  if (format !== "json" && format !== "csv") return null;
  const start = params.get("start");
  const end = params.get("end");
  if ((start !== null || end !== null) && !validPeriod(start, end)) return null;
  // Leave both days inclusive. The database applies the reporting time zone.
  return { format, start, end };
}

export function patrolReportPath(period, format = "json") {
  if (format !== "json" && format !== "csv") return null;
  const params = new URLSearchParams();
  // Only explicit null selects the default view. An invalid range must never
  // broaden a report or its export.
  if (period !== null) {
    if (!period || typeof period !== "object" || Array.isArray(period)) return null;
    const { start, end } = period;
    if (!validPeriod(start, end)) return null;
    params.set("start", start);
    params.set("end", end);
  }
  if (format === "csv") params.set("format", format);
  const query = params.toString();
  return query ? reportPath + "?" + query : reportPath;
}
