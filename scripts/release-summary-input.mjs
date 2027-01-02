import { parseArgs } from "node:util";
import { parseReleaseRecord } from "../lib/release-record.mjs";
import { releaseWindow, summarizeRelease } from "../lib/release-summary.mjs";

function optionsFor(args) {
  const { values } = parseArgs({
    args, allowPositionals: false, strict: true,
    options: {
      ...Object.fromEntries(["from", "to", "step-seconds", "expected-sha", "previous-sha", "transition-at", "rollback-at"]
        .map(name => [name, { type: "string", multiple: true }])),
      intervals: { type: "boolean", multiple: true }
    }
  });
  if (Object.values(values).some(list => list.length !== 1) || !/^[1-9]\d*$/.test(values["step-seconds"]?.[0])) {
    throw new Error("Invalid arguments");
  }
  const options = {
    from: values.from?.[0], to: values.to?.[0], expected: values["expected-sha"]?.[0],
    previous: values["previous-sha"]?.[0], transitionAt: values["transition-at"]?.[0],
    rollbackAt: values["rollback-at"]?.[0],
    stepSeconds: Number(values["step-seconds"][0]), intervals: values.intervals?.[0] === true
  };
  releaseWindow(options);
  return options;
}

async function readInput(stream) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  for await (const chunk of stream) {
    bytes += chunk.byteLength;
    if (bytes > 32 * 1024 * 1024) throw new Error("Input limit exceeded");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

function* rows(text) {
  let start = 0;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const line = text.slice(start, end === -1 ? text.length : end);
    if (line.length > 2048) throw new Error("Line limit exceeded");
    if (line.trim()) yield parseReleaseRecord(line);
    if (end === -1) break;
    start = end + 1;
  }
}

// All errors are local. Never print parser diagnostics or lines of input.
export async function releaseSummaryCommand(args, input) {
  let options;
  try {
    options = optionsFor(args);
    if (input.isTTY) throw new Error("Missing redirected input");
  } catch {
    return { code: 64, error: "Usage: node scripts/summarize-release.mjs --from <UTC> --to <UTC> --step-seconds <integer> --expected-sha <SHA> [--previous-sha <SHA> --transition-at <UTC> [--rollback-at <UTC>]] [--intervals] < checks.jsonl" };
  }
  try {
    const report = summarizeRelease(rows(await readInput(input)), options);
    const periods = report.before ? [report.before, report.after] : [report];
    if (report.rollback) periods.push(report.rollback);
    const code = periods.some(item => item.missing || item.unconfirmed) ? 1
      : periods.every(item => item.verified === item.slots) ? 0 : 2;
    return { code, report };
  } catch {
    return { code: 65, error: "Invalid release observations or input limit exceeded. No summary produced." };
  }
}
