import { publicIndex } from "../../lib/public-index.mjs";

// Use the configured site origin at build time, never the incoming Host.
export const dynamic = "force-static";

export function GET() {
  return new Response(publicIndex(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
