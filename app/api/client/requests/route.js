import {NextResponse} from "next/server";
import {getSession} from "../../../../lib/auth";
import {database} from "../../../../lib/db";
import {requestIsSameSite} from "../../../../lib/origin.mjs";
import {readJsonBody,bodyFailure} from "../../../../lib/read-json.mjs";
import {validateClientRequest} from "../../../../lib/client-requests.mjs";
import {serviceRequestId} from "../../../../lib/service-request-id.mjs";
import {serviceQueueResponse} from "../../../../lib/service-queue";
import {insertServiceRequest} from "../../../../lib/service-journal.mjs";
import {acceptsServiceView,serviceViewHeaders} from "../../../../lib/service-view.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function clientAccess(request){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_client")||!acceptsServiceView(session,request.headers.get("X-Service-View")))
    return {error:NextResponse.json({error:"Accès client refusé."},{status:403,headers:{"Cache-Control":"private, no-store"}})};
  const pool=database();
  if(!pool)return {error:NextResponse.json({error:"Base non configurée."},{status:503})};
  return {session,pool};
}
export async function GET(request){
  const ctx=await clientAccess(request);
  if(ctx.error)return ctx.error;
  const response=await serviceQueueResponse(request,ctx,"globesecure_client");
  if(response.ok&&request.headers.has("X-Service-View"))response.headers.set("X-Service-View",request.headers.get("X-Service-View"));
  return response;
}
export async function POST(request){
  const ctx=await clientAccess(request);
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  if(process.env.PRIVACY_POLICY_APPROVED!=="true")return NextResponse.json({error:"Collecte de demandes non activée."},{status:503});
  let body;
  try{body=await readJsonBody(request);}catch(error){
    const failure=bodyFailure(error);
    return NextResponse.json({error:failure.message},{status:failure.status});
  }
  const data=validateClientRequest(body);
  if(!data)return NextResponse.json({error:"Vérifiez le service, l’objet, la description et le consentement."},{status:400});
  const conn=await ctx.pool.connect().catch(()=>null);
  if(!conn)return NextResponse.json({error:"Base indisponible."},{status:503});
  try {
    await conn.query("BEGIN");
    // Enforce a durable per-identity quota without trusting spoofable IP headers.
    await conn.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[ctx.session.tenant,ctx.session.sub]);
    // Resolve a prior receipt under the same author lock as the insert.
    // A retry of the tenth request must still work with a full quota.
    const id=data.attemptId?serviceRequestId(ctx.session,data.attemptId):null;
    const headers={"Cache-Control":"private, no-store",...serviceViewHeaders(request)};
    if(id){
      const prior=await conn.query(
        "SELECT id,service,title,description,status,created_at,updated_at FROM gs_client_requests WHERE tenant_id=$1 AND author_sub=$2 AND id=$3",
        [ctx.session.tenant,ctx.session.sub,id]);
      const row=prior.rows[0];
      if(row){
        await conn.query("ROLLBACK");
        if(row.service!==data.service||row.title!==data.title||row.description!==data.description){
          return NextResponse.json({error:"Cette tentative correspond à une autre demande. Vérifiez la liste."},{status:409,headers});
        }
        return NextResponse.json({request:row,replayed:true,attemptId:data.attemptId},{status:200,headers});
      }
    }
    const created=await insertServiceRequest(conn,ctx.session,data,id);
    if(!created){
      await conn.query("ROLLBACK");
      return NextResponse.json({error:"Maximum de 10 demandes par 24 h atteint pour ce compte."},{status:429});
    }
    await conn.query("COMMIT");
    const receipt={request:created};
    if(data.attemptId)receipt.attemptId=data.attemptId;
    return NextResponse.json(receipt,{status:201,headers});
  }catch{
    await conn.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Enregistrement indisponible."},{status:503});
  }finally{conn.release();}
}
