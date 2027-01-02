const reportPath = "/api/supervision/patrol/schedule";
const hourMs = 3600000;
const localDate = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
});

function torontoDay(instant) {
  const parts = Object.fromEntries(localDate.formatToParts(instant).map(({ type, value }) => [type, value]));
  return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day;
}

function calendarDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  // Date.parse rolls some impossible dates into the following month.
  const instant = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

function validPeriod(start, end) {
  return calendarDay(start) && calendarDay(end) && start <= end;
}

// Iterate real UTC instants, never a sequence of 24 wall-clock labels.
// Montréal midnight falls after UTC midnight. Include the start of the
// next UTC day so the last local hours are available as well.
export function patrolHours(day) {
  if (!calendarDay(day)) return [];
  const midnight = Date.parse(day + "T00:00:00Z");
  const hours = [];
  for (let i = 0; i < 30; i++) {
    const instant = midnight + i * hourMs;
    if (torontoDay(instant) === day) hours.push(new Date(instant).toISOString());
  }
  return hours;
}

function validHour(start, end, hour) {
  if (start === null || start !== end || typeof hour !== "string") return false;
  const instant = Date.parse(hour);
  return Number.isFinite(instant) && instant % hourMs === 0 &&
    new Date(instant).toISOString() === hour && torontoDay(instant) === start;
}

export function parsePatrolReportQuery(params) {
  if (!(params instanceof URLSearchParams)) return null;
  const seen = new Set();
  for (const key of params.keys()) {
    if (!["start", "end", "format", "hour"].includes(key) || seen.has(key)) return null;
    seen.add(key);
  }
  const format = params.get("format") ?? "json";
  if (format !== "json" && format !== "csv") return null;
  const start = params.get("start");
  const end = params.get("end");
  if ((start !== null || end !== null) && !validPeriod(start, end)) return null;
  if (params.has("hour")) {
    const hour = params.get("hour");
    return validHour(start, end, hour) ? { format, start, end, hour } : null;
  }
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
    if ("hour" in period) {
      if (!validHour(start, end, period.hour)) return null;
      params.set("hour", period.hour);
    }
  }
  if (format === "csv") params.set("format", format);
  const query = params.toString();
  return query ? reportPath + "?" + query : reportPath;
}

export function matchesPatrolReport(data, period) {
  if (!Array.isArray(data?.plans) || data.plans.length > 200) return false;
  const expected = patrolReportPath(period);
  if (!expected || expected !== patrolReportPath(data.period)) return false;
  if (!period) return true;
  if (!period.hour) return data.plans.every(plan => {
    const due = Date.parse(plan?.due_at);
    if (!Number.isFinite(due)) return false;
    const day = torontoDay(due);
    return day >= period.start && day <= period.end;
  });
  const from = Date.parse(period.hour);
  return data.plans.every(plan => {
    const due = Date.parse(plan?.due_at);
    return due >= from && due < from + hourMs;
  });
}

export function patrolReportLimit(period) {
  if (period?.hour) return "Cette heure dépasse 200 contrôles. Aucun rapport partiel ne sera produit.";
  if (period?.start && period.start === period.end) return "Plus de 200 contrôles ce jour-là. Choisissez une tranche horaire.";
  return "Plus de 200 contrôles. Sélectionnez une seule journée pour choisir une heure.";
}
