import { handleSiteTasks } from "../../../../lib/site-task-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request) {
  return handleSiteTasks(request, "globesecure_supervisor");
}

export function POST(request) {
  return handleSiteTasks(request, "globesecure_supervisor");
}
