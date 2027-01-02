const zone = "America/Toronto";
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
});
const timestamp = new Intl.DateTimeFormat("fr-CA", {
  timeZone: zone, year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "longOffset"
});

export function validServiceDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function serviceDay(instant) {
  const parts = Object.fromEntries(calendar.formatToParts(new Date(instant)).map(p => [p.type, p.value]));
  return [parts.year.padStart(4, "0"), parts.month, parts.day].join("-");
}

export function formatServiceTime(instant) {
  return timestamp.format(new Date(instant));
}
