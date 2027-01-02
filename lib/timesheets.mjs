const isoDay=/^\d{4}-\d{2}-\d{2}$/;
export function timesheetPeriod(start, end, now=Date.now()) {
  const today=new Date(now).toISOString().slice(0,10);
  const endText=end || today;
  const startText=start || new Date(now-30*86400_000).toISOString().slice(0,10);
  if(!isoDay.test(startText)||!isoDay.test(endText))return null;
  const first=new Date(startText+"T00:00:00Z");
  const last=new Date(endText+"T00:00:00Z");
  if(!Number.isFinite(first.getTime())||!Number.isFinite(last.getTime()))return null;
  if(first.toISOString().slice(0,10)!==startText||last.toISOString().slice(0,10)!==endText)return null;
  if(last<first||last.getTime()-first.getTime()>92*86400_000||last.getTime()>now+86400_000)return null;
  return {start:first.toISOString(),until:new Date(last.getTime()+86400_000).toISOString(),startDay:startText,endDay:endText};
}
export function agentTimesheetPeriod(search = new URLSearchParams(), now = Date.now()) {
  for (const name of ["start", "end"]) {
    if (search.getAll(name).length > 1 || search.get(name) === "") return null;
  }
  // The end date is inclusive. Today plus the preceding 29 days is 30 days.
  if (!search.has("start") && !search.has("end")) {
    const first = new Date(now - 29 * 86400_000).toISOString().slice(0, 10);
    return timesheetPeriod(first, null, now);
  }
  return timesheetPeriod(search.get("start"), search.get("end"), now);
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
