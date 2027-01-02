import {NextResponse} from "next/server";
import {getSession} from "../../../../../lib/auth";
import {database} from "../../../../../lib/db";
import {requestIsSameSite} from "../../../../../lib/origin.mjs";
import {checkpointVersionSql} from "../../../../../lib/patrol-directory.mjs";
import {readJsonBody,bodyFailure} from "../../../../../lib/read-json.mjs";
import {parsePatrolSchedule,parsePatrolCancellation,patrolDueStatus,patrolScheduleFrom,patrolScheduleSelect,exportPatrolReport} from "../../../../../lib/patrol-schedule.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function access(){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_supervisor"))return {error:NextResponse.json({error:"Accès supervision refusé."},{status:403})};
  const pool=database();
  if(!pool)return {error:NextResponse.json({error:"Base de données non configurée."},{status:503})};
  return {session,pool};
}
export async function GET(request){
  const ctx=await access();
  if(ctx.error)return ctx.error;
  const format=new URL(request.url).searchParams.get("format")||"json";
  if(!["json","csv"].includes(format))return NextResponse.json({error:"Format demandé invalide."},{status:400});
  try{
    const result=await ctx.pool.query(
      patrolScheduleSelect+patrolScheduleFrom+
      " WHERE p.tenant_id=$1 AND a.ends_at>=now()-interval '7 days' ORDER BY p.due_at ASC LIMIT 201",
      [ctx.session.tenant]);
    if(result.rowCount>200)return NextResponse.json({error:"Trop de rondes à afficher. Réduisez le nombre de planifications."},{status:422});
    const now=Date.now();
    const plans=result.rows.map(p=>({...p,display_status:patrolDueStatus(p,now)}));
    if(format==="csv")return new Response(exportPatrolReport(plans),{headers:{
      "Content-Type":"text/csv; charset=utf-8",
      "Content-Disposition":'attachment; filename="globesecure-rondes-planifiees.csv"',
      "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"
    }});
    return NextResponse.json({plans,checked_at:new Date(now).toISOString()},{headers:{"Cache-Control":"no-store"}});
  }catch{return NextResponse.json({error:"Suivi des rondes indisponible."},{status:503});}
}
export async function POST(request){
  const ctx=await access();
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try{body=await readJsonBody(request);}catch(e){const f=bodyFailure(e);return NextResponse.json({error:f.message},{status:f.status});}
  const plan=parsePatrolSchedule(body);
  if(!plan)return NextResponse.json({error:"Affectation, point, échéance ou délai invalide."},{status:400});
  const client=await ctx.pool.connect().catch(()=>null);
  if(!client)return NextResponse.json({error:"Base de données inaccessible."},{status:503});
  try{
    await client.query("BEGIN");
    const eligible=await client.query(
      `SELECT ${checkpointVersionSql},
              c.updated_at=c.created_at AS original_checkpoint
       FROM gs_assignments a
       JOIN gs_patrol_checkpoints c ON c.tenant_id=a.tenant_id AND c.id=$3 AND c.site_id=a.site_id
       JOIN gs_sites s ON s.tenant_id=c.tenant_id AND s.id=c.site_id
       WHERE a.tenant_id=$1 AND a.id=$2 AND a.status='scheduled'
         AND a.ends_at>now() AND c.active=true AND s.active=true
       FOR SHARE OF a,c,s`,[ctx.session.tenant,plan.assignmentId,plan.checkpointId]);
    if(!eligible.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Quart, site ou point absent/inactif dans votre organisation."},{status:404});
    }
    const point=eligible.rows[0];
    // The rescheduler takes FOR UPDATE on this same assignment. If we
    // waited for that lock, a new statement sees its committed history.
    // Older forms can only refer to the original, never edited assignment.
    const history=await client.query(
      `SELECT count(*)::text AS revision FROM gs_assignment_changes
       WHERE tenant_id=$1 AND assignment_id=$2`,[ctx.session.tenant,plan.assignmentId]);
    if(history.rows[0].revision!==(plan.expectedRevision??"0")){
      await client.query("ROLLBACK");
      return NextResponse.json({
        code:"STALE_ASSIGNMENT",error:"Le quart a changé. Relisez l’affectation et choisissez le point de nouveau."
      },{status:409,headers:{"Cache-Control":"private, no-store"}});
    }
    // The checkpoint is still share-locked. Both timestamps default to
    // now() on insertion. Edits and rotations advance updated_at by at
    // least one microsecond, even on a rapid disable/re-enable cycle.
    const samePoint=plan.expectedCheckpointVersion===undefined
      ?point.original_checkpoint===true
      :point.version===plan.expectedCheckpointVersion;
    if(!samePoint){
      await client.query("ROLLBACK");
      return NextResponse.json({
        code:"STALE_CHECKPOINT",error:"Ce point a changé. Relisez le quart et choisissez le point de nouveau."
      },{status:409,headers:{"Cache-Control":"private, no-store"}});
    }
    // The initial request may have waited for an assignment, checkpoint
    // or site lock. Check the actual write window after those waits. Keep
    // PostgreSQL precision and the same 120 x 24 hours as the request parser.
    const result=await client.query(`
      WITH planned AS (
        INSERT INTO gs_patrol_schedule
          (tenant_id,assignment_id,checkpoint_id,due_at,grace_minutes,created_by_sub,created_at)
        SELECT a.tenant_id,a.id,$3::uuid,$4::timestamptz,$5::integer,$6::text,statement_timestamp()
        FROM gs_assignments a
        WHERE a.tenant_id=$1 AND a.id=$2 AND a.status='scheduled'
          AND a.ends_at>statement_timestamp()
          AND $4::timestamptz>=a.starts_at AND $4::timestamptz<a.ends_at
          AND $4::timestamptz BETWEEN statement_timestamp()-interval '5 minutes'
                                  AND statement_timestamp()+interval '2880 hours'
        RETURNING id,tenant_id,assignment_id,checkpoint_id,due_at,grace_minutes,status,created_by_sub,created_at
      ), recorded AS (
        INSERT INTO gs_patrol_schedule_events(tenant_id,schedule_id,actor_sub,action,created_at)
        SELECT tenant_id,id,created_by_sub,'create',created_at FROM planned
        RETURNING tenant_id,actor_sub,created_at
      ), audited AS (
        INSERT INTO gs_audit(tenant_id,actor_sub,action,at)
        SELECT tenant_id,actor_sub,'patrol.schedule.create',created_at FROM recorded
        RETURNING id
      )
      SELECT id,assignment_id,checkpoint_id,due_at,grace_minutes,status,
             (SELECT count(*)=1 FROM audited) AS logged
      FROM planned`,
      [ctx.session.tenant,plan.assignmentId,plan.checkpointId,plan.dueAt,plan.graceMinutes,ctx.session.sub]);
    if(!result.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Échéance hors du quart ou du délai permis. Actualisez le quart et vérifiez l’heure."},{status:400});
    }
    const {logged,...created}=result.rows[0];
    if(result.rowCount!==1||logged!==true)throw new Error("Incomplete patrol history");
    await client.query("COMMIT");
    return NextResponse.json({plan:created},{status:201,headers:{"Cache-Control":"no-store"}});
  }catch(e){
    await client.query("ROLLBACK").catch(()=>{});
    if(e?.code==="23505")return NextResponse.json({error:"Un contrôle est déjà planifié pour ce point et cette affectation."},{status:409});
    return NextResponse.json({error:"Planification indisponible."},{status:503});
  }finally{client.release();}
}
export async function PATCH(request){
  const ctx=await access();
  if(ctx.error)return ctx.error;
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try{body=await readJsonBody(request);}catch(e){const f=bodyFailure(e);return NextResponse.json({error:f.message},{status:f.status});}
  const change=parsePatrolCancellation(body);
  if(!change)return NextResponse.json({error:"Annulation invalide."},{status:400});
  const client=await ctx.pool.connect().catch(()=>null);
  if(!client)return NextResponse.json({error:"Base de données inaccessible."},{status:503});
  try{
    await client.query("BEGIN");
    const changed=await client.query(
      "UPDATE gs_patrol_schedule SET status='cancelled',cancelled_by_sub=$3,cancelled_at=now() WHERE tenant_id=$1 AND id=$2 AND status='scheduled' AND due_at>now() RETURNING id",
      [ctx.session.tenant,change.id,ctx.session.sub]);
    if(!changed.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Contrôle introuvable, déjà dû ou déjà annulé."},{status:404});
    }
    await client.query("INSERT INTO gs_patrol_schedule_events(tenant_id,schedule_id,actor_sub,action) VALUES($1,$2,$3,'cancel')",[ctx.session.tenant,change.id,ctx.session.sub]);
    await client.query("INSERT INTO gs_audit(tenant_id,actor_sub,action) VALUES($1,$2,'patrol.schedule.cancel')",[ctx.session.tenant,ctx.session.sub]);
    await client.query("COMMIT");
    return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
  }catch{
    await client.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Annulation indisponible."},{status:503});
  }finally{client.release();}
}
