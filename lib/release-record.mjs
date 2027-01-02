// The probe and its saved records have independent size limits. Parse one
// bounded record at a time and never return ambiguous evidence.
export function parseReleaseRecord(text) {
  const record = JSON.parse(text);
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new TypeError("Expected a release record");
  }
  // JSON.parse decodes key escapes and keeps the last value of repeated
  // names. In valid JSON each outer member contributes exactly one colon.
  // Skip whole quoted strings, including escaped quotes and backslashes.
  let depth = 0;
  let members = 0;
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}:]/g)) {
    if (token === "{") depth++;
    else if (token === "}") depth--;
    else if (token === ":" && depth === 1) members++;
  }
  if (members !== Object.keys(record).length) throw new Error("Repeated release record field");
  return record;
}
