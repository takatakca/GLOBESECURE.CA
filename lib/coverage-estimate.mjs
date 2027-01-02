function count(value) {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim()) || null;
}

// Convert quarter-hours to integer minutes before multiplying. Neither a
// clock time nor a start date is needed to estimate the total person-hours.
function minutes(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  if (fraction % 25) return null;
  const duration = Number(match[1]) * 60 + (fraction / 25) * 15;
  return duration > 0 && duration <= 1440 ? duration : null;
}

export function estimateCoverage({ periods, people, minimum, maximum } = {}) {
  const repeats = count(periods);
  if (!repeats) return { field: "periods", reason: "count" };
  const staff = count(people);
  if (!staff) return { field: "people", reason: "count" };
  const low = minutes(minimum);
  if (!low) return { field: "minimum", reason: "duration" };
  const fixed = maximum === undefined || (typeof maximum === "string" && !maximum.trim());
  const high = fixed ? low : minutes(maximum);
  if (!high) return { field: "maximum", reason: "duration" };
  if (high < low) return { field: "maximum", reason: "order" };
  // At the input limits 999999 × 999999 × 1440 still fits a safe integer.
  return { minMinutes: repeats * staff * low, maxMinutes: repeats * staff * high };
}

// Six full-size schedules still fit in safe integer minutes. A seventh
// could exceed Number.MAX_SAFE_INTEGER with the same per-field limits.
export const maxSchedules = 6;

export function estimateSchedule(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > maxSchedules) return null;
  const result = { rows: [], minMinutes: 0, maxMinutes: 0 };
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (!Object.hasOwn(rows, index) || !row || typeof row !== "object" || Array.isArray(row)) return null;
    const subtotal = estimateCoverage(row);
    if (subtotal.field) return { index, ...subtotal };
    result.rows.push(subtotal);
    result.minMinutes += subtotal.minMinutes;
    result.maxMinutes += subtotal.maxMinutes;
  }
  return result;
}

export function coverageHours({ minMinutes, maxMinutes }, lang) {
  const number = new Intl.NumberFormat({ fr: "fr-CA", en: "en-CA", es: "es-ES" }[lang], {
    maximumFractionDigits: 2
  });
  const hours = value => number.format(value / 60) + " h";
  return minMinutes === maxMinutes ? hours(minMinutes) : hours(minMinutes) + " – " + hours(maxMinutes);
}
