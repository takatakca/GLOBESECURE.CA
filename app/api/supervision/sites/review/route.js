import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { requestIsSameSite } from "../../../../../lib/origin.mjs";
import { readJsonBody, bodyFailure } from "../../../../../lib/read-json.mjs";
import { validSiteLookup, validSiteReview } from "../../../../../lib/site-review.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const failure = (status, error) => NextResponse.json({ error }, { status, headers });

// Read only. Match the tenant's Unicode uniqueness rule (migration 012).
// In a C locale the original index (007) can miss accented capitals.
export async function POST(request) {
  const session = await getSession();
  if (!session?.roles?.includes("globesecure_supervisor") || !requestIsSameSite(request)) {
    return failure(403, "Accès à la supervision refusé.");
  }
  if (new URL(request.url).search) return failure(400, "Recherche de site invalide.");
  let lookup;
  try {
    lookup = await readJsonBody(request, 1024);
  } catch (error) {
    const problem = bodyFailure(error);
    return failure(problem.status, problem.message);
  }
  if (!validSiteLookup(lookup)) return failure(400, "Recherche de site invalide.");
  const pool = database();
  if (!pool) return failure(503, "Consultation indisponible.");
  try {
    const { rows } = lookup.id
      ? await pool.query("SELECT id,name,city,active FROM gs_sites WHERE tenant_id=$1 AND id=$2::uuid", [session.tenant, lookup.id])
      : await pool.query(`
          SELECT id,name,city,active FROM gs_sites
          WHERE tenant_id=$1 AND lower(name COLLATE "und-x-icu")=lower($2::text COLLATE "und-x-icu")
          LIMIT 2`, [session.tenant, lookup.name]);
    const data = { lookup, site: rows[0] ?? null };
    if (rows.length > 1 || !validSiteReview(data, lookup)) return failure(503, "Consultation indisponible.");
    return NextResponse.json(data, { headers });
  } catch {
    return failure(503, "Consultation indisponible.");
  }
}
