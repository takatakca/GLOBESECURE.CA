// All successful patrol and site responses are private JSON. Reject a
// partial representation before decoding, even if the bytes form valid
// JSON. A receipt can contain a one-time credential.
export function validPatrolResponse(response, expectedStatus = 200) {
  if (![200, 201].includes(expectedStatus) || response?.status !== expectedStatus || response.redirected) return false;
  const headers = response.headers;
  if (typeof headers?.get !== "function" || headers.get("content-range") !== null) return false;
  const type = headers.get("content-type")?.trim();
  if (!/^application\/json(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:utf-8|"utf-8"))?$/i.test(type)) return false;
  // Accept the directives emitted by the API or a stricter framework
  // default. Do not treat text inside a quoted extension as a directive.
  const cache = headers.get("cache-control");
  if (!cache) return false;
  const directives = cache.toLowerCase().split(",").map(part => part.trim());
  return directives.includes("no-store") && directives.every(part =>
    /^(?:private|no-cache|no-store|must-revalidate|proxy-revalidate|no-transform|(?:max-age|s-maxage)[ \t]*=[ \t]*0)$/.test(part));
}
