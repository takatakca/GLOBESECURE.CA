// PostgreSQL's calendar has no year zero. Only absent dates may use a default.
const isoDay=/^(?!0000-)\d{4}-\d{2}-\d{2}$/;
export function timesheetPeriod(start, end, now=Date.now()) {
  const today=new Date(now).toISOString().slice(0,10);
  const endText=end ?? today;
  const startText=start ?? new Date(now-30*86400_000).toISOString().slice(0,10);
  if(typeof startText!=="string"||typeof endText!=="string"||!isoDay.test(startText)||!isoDay.test(endText))return null;
  const first=new Date(startText+"T00:00:00Z");
  const last=new Date(endText+"T00:00:00Z");
  if(!Number.isFinite(first.getTime())||!Number.isFinite(last.getTime()))return null;
  if(first.toISOString().slice(0,10)!==startText||last.toISOString().slice(0,10)!==endText)return null;
  if(last<first||last.getTime()-first.getTime()>92*86400_000||last.getTime()>now+86400_000)return null;
  return {start:first.toISOString(),until:new Date(last.getTime()+86400_000).toISOString(),startDay:startText,endDay:endText};
}

// Parse decoded keys once so repeated or unsupported filters can never
// silently widen a report or choose an unintended export format.
function timesheetQuery(search, supervisor, now) {
  const seen = new Set();
  for (const [key, value] of search) {
    if (!["start", "end", "format"].includes(key) || seen.has(key) || !value) return null;
    seen.add(key);
  }
  const format = search.get("format") ?? "json";
  if (format !== "json" && !(supervisor && format === "csv")) return null;
  // Agent history defaults to 30 inclusive dates. Preserve the existing
  // supervisor range and the defaults for requests with just one endpoint.
  const start = !supervisor && !seen.has("start") && !seen.has("end")
    ? new Date(now - 29 * 86400_000).toISOString().slice(0, 10) : search.get("start");
  const period = timesheetPeriod(start, search.get("end"), now);
  return period ? { period, format } : null;
}

export function supervisorTimesheetQuery(search, now = Date.now()) {
  return timesheetQuery(search, true, now);
}

export function agentTimesheetPeriod(search = new URLSearchParams(), now = Date.now()) {
  return timesheetQuery(search, false, now)?.period ?? null;
}

export function timesheetEntries(payload, period, limit) {
  if (!period || payload?.period?.start !== period.startDay || payload?.period?.end !== period.endDay ||
      !Array.isArray(payload.entries) || payload.entries.length > limit) return null;
  const ids = new Set();
  const first = Date.parse(period.start), until = Date.parse(period.until);
  for (const row of payload.entries) {
    if (!row || typeof row.id !== "string" || !row.id || ids.has(row.id) ||
        !["unreviewed", "approved", "revoked"].includes(row.review_status) ||
        !Number.isFinite(row.hours) || row.hours < 0 ||
        typeof row.started_at !== "string" || typeof row.stopped_at !== "string") return null;
    const start = Date.parse(row.started_at), stop = Date.parse(row.stopped_at);
    if (!Number.isFinite(start) || !Number.isFinite(stop) || stop < start || start < first || start >= until) return null;
    ids.add(row.id);
  }
  return payload.entries;
}

// PostgreSQL rounds hours to hundredths. Account for sub-millisecond
// precision lost while serializing timestamps from the same shift.
export function consistentShiftHours(row) {
  const start = Date.parse(row.started_at);
  const stop = Date.parse(row.stopped_at);
  return Number.isFinite(start) && Number.isFinite(stop) && stop >= start &&
    new Date(start).toISOString() === row.started_at && new Date(stop).toISOString() === row.stopped_at &&
    Number.isFinite(row.hours) && row.hours >= 0 && Math.round(row.hours * 100) / 100 === row.hours &&
    Math.abs(row.hours - (stop - start) / 3_600_000) <= 0.005001;
}

export function csvCell(value) {
  let s=value==null?"":String(value);
  // Guard spreadsheet formula injection even after whitespace.
  if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
export function exportTimesheets(rows) {
  const columns=["agent_sub","started_at","stopped_at","hours","review_status"];
  return "\uFEFF"+[columns.join(","),...rows.map(item=>columns.map(key=>csvCell(item[key])).join(","))].join("\r\n")+"\r\n";
}
