import {NextResponse} from "next/server";
import {getSession} from "../../../../lib/auth";
import {database} from "../../../../lib/db";
import {requestIsSameSite} from "../../../../lib/origin.mjs";
import {readJsonBody,bodyFailure} from "../../../../lib/read-json.mjs";
import {parseDirectoryQuery,readCheckpointPage,readVisitPage,readPatrolAssignments,checkpointVersionSql} from "../../../../lib/patrol-directory.mjs";
import {validPatrolAssignments} from "../../../../lib/patrol-assignments.mjs";
import {issueCheckpointCode,checkpointDigest,parseCheckpoint,parseCheckpointToggle,parseCheckpointRotation} from "../../../../lib/patrol.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function access(){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_supervisor"))return {error:NextResponse.json({error:"Accès supervision refusé."},{status:403})};
  const pool=database();
  if(!pool)return {error:NextResponse.json({error:"Base non configurée."},{status:503})};
  return {session,pool};
}
export async function GET(request){
  const ctx=await access();
  if(ctx.error)return ctx.error;
  const query=parseDirectoryQuery(new URL(request.url).searchParams);
  const headers={"Cache-Control":"private, no-store"};
  if(!query)return NextResponse.json({error:"Site, journée ou page invalide."},{status:400,headers});
  try{
    if(query.view==="assignments"){
      const page=await readPatrolAssignments(ctx.pool,ctx.session.tenant,query);
      if(!page)return NextResponse.json({error:"Revenez au début de la liste des quarts."},{status:404,headers});
      if(!validPatrolAssignments(page,query.after?[query.after]:[])){
        return NextResponse.json({error:"Actualisez la liste des quarts."},{status:503,headers});
      }
      return NextResponse.json(page,{headers});
    }
    if(query.view==="visits"){
      const history=await readVisitPage(ctx.pool,ctx.session.tenant,query);
      if(!history)return NextResponse.json({error:"Page de passages introuvable. Revenez à la première page."},{status:404,headers});
      return NextResponse.json(history,{headers});
    }
    const page=await readCheckpointPage(ctx.pool,ctx.session.tenant,query);
    if(!page)return NextResponse.json({error:"Page introuvable. Revenez à la première page."},{status:404,headers});
    if(query.siteId||query.view==="points")return NextResponse.json({...page,visits:[]},{headers});
    // Legacy directory callers still get the latest visits. A checkpoint
    // cursor is never used to position the visit list.
    const {visits}=await readVisitPage(ctx.pool,ctx.session.tenant,{siteId:null,after:null});
    return NextResponse.json({...page,visits},{headers});
  }catch{return NextResponse.json({error:"Rondes indisponibles."},{status:503});}
}
export async function POST(request){
  const ctx=await access();
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try{body=await readJsonBody(request);}catch(error){const failure=bodyFailure(error);return NextResponse.json({error:failure.message},{status:failure.status});}
  const validated=parseCheckpoint(body);
  if(!validated)return NextResponse.json({error:"Site ou nom du point invalide."},{status:400});
  const client=await ctx.pool.connect().catch(()=>null);
  if(!client)return NextResponse.json({error:"Base inaccessible."},{status:503});
  try{
    await client.query("BEGIN");
    const site=await client.query("SELECT name AS site_name,active AS site_active FROM gs_sites WHERE tenant_id=$1 AND id=$2 AND active=true FOR SHARE",[ctx.session.tenant,validated.siteId]);
    if(!site.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Site inactif, absent ou hors de cette organisation."},{status:404});
    }
    const code=issueCheckpointCode();
    const digest=checkpointDigest(code);
    const record=await client.query(
      `INSERT INTO gs_patrol_checkpoints AS c (tenant_id,site_id,label,code_digest,created_by_sub)
       VALUES($1,$2,$3,$4,$5) RETURNING id,label,site_id,active,created_at,${checkpointVersionSql}`,
      [ctx.session.tenant,validated.siteId,validated.label,digest,ctx.session.sub]);
    await client.query("INSERT INTO gs_audit(tenant_id,actor_sub,action) VALUES($1,$2,'patrol.checkpoint.create')",[ctx.session.tenant,ctx.session.sub]);
    await client.query("COMMIT");
    // Never return code_digest, and never reveal the plaintext marker again after creation.
    return NextResponse.json({checkpoint:{...record.rows[0],...site.rows[0]},code,notice:"Ce code n'est affiché qu'une seule fois. Conservez-le hors du système et ne le partagez qu'avec le personnel autorisé."},{status:201,headers:{"Cache-Control":"no-store"}});
  }catch{
    await client.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Création du point de contrôle indisponible."},{status:503});
  }finally{client.release();}
}
export async function PATCH(request){
  const ctx=await access();
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try{body=await readJsonBody(request);}catch(error){const failure=bodyFailure(error);return NextResponse.json({error:failure.message},{status:failure.status});}
  const rotation=parseCheckpointRotation(body);
  const change=parseCheckpointToggle(body);
  const edit=rotation||change;
  if(!edit)return NextResponse.json({error:"Modification ou version invalide. Actualisez les points de contrôle."},{status:400});
  const client=await ctx.pool.connect().catch(()=>null);
  if(!client)return NextResponse.json({error:"Base inaccessible."},{status:503});
  try{
    await client.query("BEGIN");
    // Serialize rotations and state changes together. A waiting transaction
    // must compare against the committed version before issuing any code.
    // A site can be suspended without changing any of its checkpoints.
    // Lock its state through commit. An informed supervisor may still
    // replace a compromised marker without enabling visits at that site.
    const locked=await client.query(
      `SELECT ${checkpointVersionSql},s.active AS site_active,s.name AS site_name
       FROM gs_patrol_checkpoints c JOIN gs_sites s ON s.tenant_id=c.tenant_id AND s.id=c.site_id
       WHERE c.tenant_id=$1 AND c.id=$2 FOR UPDATE OF c FOR SHARE OF s`,[ctx.session.tenant,edit.id]);
    if(!locked.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Point introuvable."},{status:404});
    }
    const {version,...site}=locked.rows[0];
    if(site.site_active!==edit.siteActive){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"L’état du site a changé. Actualisez les points avant de poursuivre."},
        {status:409,headers:{"Cache-Control":"private, no-store"}});
    }
    if(version!==edit.version){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Ce point a changé. Actualisez la liste et vérifiez son état avant toute nouvelle action."},
        {status:409,headers:{"Cache-Control":"private, no-store"}});
    }
    const nextVersion="GREATEST(clock_timestamp(),c.updated_at+interval '1 microsecond')";
    if(rotation){
      const code=issueCheckpointCode();
      const digest=checkpointDigest(code);
      const renewed=await client.query(
        `UPDATE gs_patrol_checkpoints AS c SET code_digest=$3,updated_at=${nextVersion}
         WHERE tenant_id=$1 AND id=$2 AND active=true RETURNING id,label,site_id,active,${checkpointVersionSql}`,
        [ctx.session.tenant,rotation.id,digest]);
      if(!renewed.rowCount){
        await client.query("ROLLBACK");
        return NextResponse.json({error:"Point absent, désactivé ou hors de votre organisation."},{status:404});
      }
      await client.query("INSERT INTO gs_audit(tenant_id,actor_sub,action) VALUES($1,$2,'patrol.checkpoint.rotate')",[ctx.session.tenant,ctx.session.sub]);
      await client.query("COMMIT");
      return NextResponse.json({checkpoint:{...renewed.rows[0],...site},code,notice:"Ancien code immédiatement désactivé. Le nouveau code n'est affiché qu'une seule fois."},{headers:{"Cache-Control":"no-store"}});
    }
    const updated=await client.query(
      `UPDATE gs_patrol_checkpoints AS c SET active=$3,updated_at=${nextVersion}
       WHERE tenant_id=$1 AND id=$2 AND active IS DISTINCT FROM $3 RETURNING id,label,site_id,active,${checkpointVersionSql}`,
      [ctx.session.tenant,change.id,change.active]);
    if(!updated.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Point introuvable ou déjà dans cet état."},{status:404});
    }
    await client.query("INSERT INTO gs_audit(tenant_id,actor_sub,action) VALUES($1,$2,$3)",[ctx.session.tenant,ctx.session.sub,change.active?"patrol.checkpoint.reactivate":"patrol.checkpoint.deactivate"]);
    await client.query("COMMIT");
    return NextResponse.json({checkpoint:{...updated.rows[0],...site}},{headers:{"Cache-Control":"no-store"}});
  }catch{
    await client.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Point de contrôle indisponible."},{status:503});
  }finally{client.release();}
}
