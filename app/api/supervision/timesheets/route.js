import { NextResponse } from "next/server";
import { getSession } from "../../../../lib/auth";
import { database } from "../../../../lib/db";
import { supervisorTimesheetQuery } from "../../../../lib/timesheets.mjs";
import { supervisorTimesheetResponse } from "../../../../lib/timesheet-response.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request) {
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_supervisor"))return NextResponse.json({error:"Accès supervision refusé."},{status:403});
  const query=supervisorTimesheetQuery(new URL(request.url).searchParams);
  if(!query)return NextResponse.json({error:"Paramètres invalides (maximum 93 jours UTC)."},{status:400});
  const {period,format}=query;
  const pool=database();
  if(!pool)return NextResponse.json({error:"Base non configurée."},{status:503});
  try {
    const result=await pool.query(
      `SELECT s.id,s.agent_sub,s.started_at,s.stopped_at,
        round(extract(epoch from(s.stopped_at-s.started_at))/3600,2)::float AS hours,
        COALESCE(a.status,'unreviewed') AS review_status,
        CASE WHEN $4::boolean THEN (
          SELECT count(*)::text FROM gs_shift_approval_events e
          WHERE e.tenant_id=s.tenant_id AND e.shift_id=s.id
        ) END AS review_version
       FROM gs_shifts s
       LEFT JOIN gs_shift_approvals a ON a.tenant_id=s.tenant_id AND a.shift_id=s.id
       WHERE s.tenant_id=$1 AND s.stopped_at IS NOT NULL AND s.started_at >= $2 AND s.started_at < $3
       ORDER BY s.started_at DESC,s.id DESC LIMIT 2001`,
      [session.tenant,period.start,period.until,format==="json"]);
    if(result.rows.length>2000)return NextResponse.json({error:"Plus de 2 000 quarts dans cette période. Réduisez la plage de dates pour un export complet."},{status:422});
    const report=supervisorTimesheetResponse(result.rows,period,format);
    if(!report)return NextResponse.json({error:"Pointages indisponibles."},{status:503,headers:{"Cache-Control":"no-store"}});
    if(format==="csv"){
      return new Response(report.csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=\"globesecure-pointages.csv\"","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
    }
    return NextResponse.json(report,{headers:{"Cache-Control":"no-store"}});
  } catch{return NextResponse.json({error:"Pointages indisponibles."},{status:503});}
}
