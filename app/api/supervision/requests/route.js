import {NextResponse} from "next/server";
import {getSession} from "../../../../lib/auth";
import {database} from "../../../../lib/db";
import {requestIsSameSite} from "../../../../lib/origin.mjs";
import {readJsonBody,bodyFailure} from "../../../../lib/read-json.mjs";
import {validateRequestDecision} from "../../../../lib/client-requests.mjs";
import {serviceQueueResponse} from "../../../../lib/service-queue";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function supervisorAccess(){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_supervisor"))return {error:NextResponse.json({error:"Accès supervision refusé."},{status:403})};
  const pool=database();
  if(!pool)return {error:NextResponse.json({error:"Base non configurée."},{status:503})};
  return {session,pool};
}
export async function GET(request){
  const ctx=await supervisorAccess();
  if(ctx.error)return ctx.error;
  return serviceQueueResponse(request,ctx,"globesecure_supervisor");
}
export async function PATCH(request){
  const ctx=await supervisorAccess();
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try{body=await readJsonBody(request);}catch(error){
    const failure=bodyFailure(error);
    return NextResponse.json({error:failure.message},{status:failure.status});
  }
  const action=validateRequestDecision(body);
  if(!action)return NextResponse.json({error:"Décision invalide."},{status:400});
  const conn=await ctx.pool.connect().catch(()=>null);
  if(!conn)return NextResponse.json({error:"Base inaccessible."},{status:503});
  try{
    await conn.query("BEGIN");
    // Wait for any earlier reviewer before taking the decision timestamp.
    // PostgreSQL rechecks the tenant and state on the row it actually locks.
    const locked=await conn.query(
      "SELECT id FROM gs_client_requests WHERE tenant_id=$1 AND id=$2 AND status=$3 FOR UPDATE",
      [ctx.session.tenant,action.id,action.from]);
    if(!locked.rowCount){
      await conn.query("ROLLBACK");
      return NextResponse.json({error:"Demande absente de cette organisation ou transition interdite."},{status:409});
    }
    // Keep a single monotonic instant, including for imported records or a
    // clock correction. Never round-trip a timestamp through JS for either log.
    const updated=await conn.query(`
      WITH changed AS (
        UPDATE gs_client_requests
        SET status=$4,reviewer_sub=$5,updated_at=GREATEST(statement_timestamp(),created_at,updated_at)
        WHERE tenant_id=$1 AND id=$2 AND status=$3
        RETURNING tenant_id,id,status,reviewer_sub,updated_at
      ), recorded AS (
        INSERT INTO gs_client_request_events(tenant_id,request_id,actor_sub,action,internal_note,created_at)
        SELECT tenant_id,id,reviewer_sub,$6::text,$7,updated_at FROM changed
      ), audited AS (
        INSERT INTO gs_audit(tenant_id,actor_sub,action,at)
        SELECT tenant_id,reviewer_sub,'request.' || $6::text,updated_at FROM changed
      )
      SELECT id,status,updated_at FROM changed`,
      [ctx.session.tenant,action.id,action.from,action.status,ctx.session.sub,action.action,action.note]);
    if(updated.rowCount!==1)throw new Error("Locked request was not updated");
    await conn.query("COMMIT");
    return NextResponse.json({request:updated.rows[0]},{headers:{"Cache-Control":"no-store"}});
  }catch{
    await conn.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Modification indisponible."},{status:503});
  }finally{conn.release();}
}
