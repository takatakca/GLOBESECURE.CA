// Both public routes return only a receipt or a generic refusal. Keep
// the same cache policy on early exits, including before reading a body.
export function intakeReply(status, body, retryAfter) {
  const headers = { "Cache-Control": "private, no-store" };
  if (status === 429) headers["Retry-After"] = String(retryAfter);
  return Response.json(body, { status, headers });
}
