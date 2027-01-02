// Keep all six PostgreSQL fractional digits. A JavaScript Date is only
// used to reject impossible calendar values, never as the version itself.
export function validCheckpointVersion(value) {
  if (typeof value !== "string" || value.startsWith("0000-") ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value)) return false;
  const milliseconds = value.slice(0, 23) + "Z";
  const time = Date.parse(milliseconds);
  return Number.isFinite(time) && new Date(time).toISOString() === milliseconds;
}
