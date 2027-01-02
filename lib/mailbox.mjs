// Shared by the public validators and the SMTP adapter. Keep the transport
// and all of its configuration out of the browser dependency graph.
const addressPattern = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export function recipient(value) {
  const address = typeof value === "string" ? value.trim() : "";
  return addressPattern.test(address) ? address : "";
}
