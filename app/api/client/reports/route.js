import { serveReportList } from "../../../../lib/report-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Keep the original four-field projection for existing callers.
export async function GET(request) {
  return serveReportList(request, { indexOnly: false });
}
