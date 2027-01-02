import { serveReportList } from "../../../../../lib/report-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  return serveReportList(request, { indexOnly: true });
}
