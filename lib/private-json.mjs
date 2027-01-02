export function jsonContentType(value) {
  return typeof value === "string" &&
    /^application\/json(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:utf-8|"utf-8"))?$/i.test(value.trim());
}

// The API returns a complete, non-cacheable representation. Fetch combines
// repeated fields, so check the whole type and every cache directive.
export function privateJsonHeaders(headers) {
  if (typeof headers?.get !== "function" || headers.get("content-range") !== null) return false;
  if (!jsonContentType(headers.get("content-type"))) return false;

  const cache = headers.get("cache-control");
  if (!cache) return false;
  const directives = cache.toLowerCase().split(",").map(value => value.trim());
  // Reject unknown extensions too. A quoted occurrence of no-store inside
  // another directive must never satisfy the policy.
  return directives.includes("no-store") && directives.every(value =>
    /^(?:private|no-store|no-cache|must-revalidate|proxy-revalidate|no-transform|(?:max-age|s-maxage)[ \t]*=[ \t]*0)$/.test(value));
}
