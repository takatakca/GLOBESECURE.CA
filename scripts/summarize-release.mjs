import { releaseSummaryCommand } from "./release-summary-input.mjs";

// Offline only. Consume saved check-release output without probing any URL.
const result = await releaseSummaryCommand(process.argv.slice(2), process.stdin);
if (result.error) console.error(result.error);
else console.log(JSON.stringify(result.report));
process.exitCode = result.code;
