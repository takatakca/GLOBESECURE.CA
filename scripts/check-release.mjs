import { checkRelease, exitStatus, healthURL } from "../lib/release-health.mjs";

// Manual, single request only. A caller must supply a previously verified
// main SHA. This tool does not read GitHub or establish which commit is main.
const args = process.argv.slice(2);
const expected = args.length === 2 && args[0] === "--expected-sha" ? args[1] : null;
const result = await checkRelease(expected, { request: fetch });
if (result.reason === "invalid_expected_sha") {
  console.error("Usage: node scripts/check-release.mjs --expected-sha <40 lowercase hex characters>");
} else {
  const { checkedAt = new Date().toISOString(), ...outcome } = result;
  console.log(JSON.stringify({ url: healthURL, checkedAt, ...outcome }));
}
process.exitCode = exitStatus(result);
