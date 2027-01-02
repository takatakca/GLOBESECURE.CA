import {NextResponse} from "next/server";
import {getSession} from "../../../../lib/auth";
import {database} from "../../../../lib/db";
import {requestIsSameSite} from "../../../../lib/origin.mjs";
import {bodyFailure} from "../../../../lib/read-json.mjs";
import {readServiceCommand} from "../../../../lib/service-command.mjs";
import {validateRequestDecision} from "../../../../lib/client-requests.mjs";
import {serviceQueueResponse} from "../../../../lib/service-queue";
import {transitionServiceRequest} from "../../../../lib/service-journal.mjs";
import {acceptsSupervisorView,serviceViewHeaders} from "../../../../lib/service-view.mjs";
import {hasRole} from "../../../../lib/roles.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function supervisorAccess(request){
  const session=await getSession();
  if(!hasRole(session,"globesecure_supervisor")||!acceptsSupervisorView(session,request.headers.get("X-Service-View")))
    return {error:NextResponse.json({error:"Accès supervision refusé."},{status:403,headers:{"Cache-Control":"private, no-store"}})};
  const pool=database();
  if(!pool)return {error:NextResponse.json({error:"Base non configurée."},{status:503})};
  return {session,pool,viewHeaders:serviceViewHeaders(request)};
}
export async function GET(request){
  const ctx=await supervisorAccess(request);
  if(ctx.error)return ctx.error;
  return serviceQueueResponse(request,ctx,"globesecure_supervisor");
}
export async function PATCH(request){
  const ctx=await supervisorAccess(request);
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try{body=await readServiceCommand(request);}catch(error){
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
    const updated=await transitionServiceRequest(conn,ctx.session,action);
    await conn.query("COMMIT");
    return NextResponse.json({request:updated},{headers:{"Cache-Control":"private, no-store",...ctx.viewHeaders}});
  }catch{
    await conn.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Modification indisponible."},{status:503});
  }finally{conn.release();}
}
