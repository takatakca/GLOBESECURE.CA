import {NextResponse} from "next/server";
import {getSession} from "../../../../lib/auth";
import {database} from "../../../../lib/db";
import {requestIsSameSite} from "../../../../lib/origin.mjs";
import {readJsonBody,bodyFailure} from "../../../../lib/read-json.mjs";
import {validateClientRequest} from "../../../../lib/client-requests.mjs";
import {serviceRequestId} from "../../../../lib/service-request-id.mjs";
import {serviceQueueResponse} from "../../../../lib/service-queue";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function clientAccess(){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_client"))return {error:NextResponse.json({error:"Accès client refusé."},{status:403})};
  const pool=database();
  if(!pool)return {error:NextResponse.json({error:"Base non configurée."},{status:503})};
  return {session,pool};
}
export async function GET(request){
  const ctx=await clientAccess();
  if(ctx.error)return ctx.error;
  return serviceQueueResponse(request,ctx,"globesecure_client");
}
export async function POST(request){
  const ctx=await clientAccess();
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
    const headers={"Cache-Control":"private, no-store"};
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
    // now() dates back to BEGIN, possibly before a long wait for this
    // author. Use one statement after the lock for both the rolling window
    // and the receipt, and copy its full PostgreSQL precision to the audit.
    const created=await conn.query(`
      WITH submitted AS (
        INSERT INTO gs_client_requests
          (tenant_id,author_sub,service,title,description,id,created_at,updated_at)
        SELECT $1,$2,$3,$4,$5,COALESCE($6::uuid,gen_random_uuid()),
               statement_timestamp(),statement_timestamp()
        WHERE (
          SELECT count(*) FROM gs_client_requests
          WHERE tenant_id=$1 AND author_sub=$2
            AND created_at>=statement_timestamp()-interval '24 hours'
        )<10
        RETURNING tenant_id,author_sub,id,service,title,description,status,created_at,updated_at
      ), audited AS (
        INSERT INTO gs_audit(tenant_id,actor_sub,action,at)
        SELECT tenant_id,author_sub,'request.submit',created_at FROM submitted
      )
      SELECT id,service,title,description,status,created_at,updated_at FROM submitted`,
      [ctx.session.tenant,ctx.session.sub,data.service,data.title,data.description,id]);
    if(!created.rowCount){
      await conn.query("ROLLBACK");
      return NextResponse.json({error:"Maximum de 10 demandes par 24 h atteint pour ce compte."},{status:429});
    }
    await conn.query("COMMIT");
    const receipt={request:created.rows[0]};
    if(data.attemptId)receipt.attemptId=data.attemptId;
    return NextResponse.json(receipt,{status:201,headers});
  }catch{
    await conn.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Enregistrement indisponible."},{status:503});
  }finally{conn.release();}
}
