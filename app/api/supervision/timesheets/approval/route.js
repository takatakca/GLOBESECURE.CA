import { NextResponse } from "next/server";
import { getSession } from "../../../../../lib/auth";
import { database } from "../../../../../lib/db";
import { requestIsSameSite } from "../../../../../lib/origin.mjs";
import { readJsonBody,bodyFailure } from "../../../../../lib/read-json.mjs";
import { nextReviewVersion, parseApproval } from "../../../../../lib/approval.mjs";
export const runtime="nodejs";
export async function POST(request) {
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_supervisor"))return NextResponse.json({error:"Accès supervision refusé."},{status:403});
  if(!requestIsSameSite(request))return NextResponse.json({error:"Origine invalide."},{status:403});
  let body;
  try {body=await readJsonBody(request);}catch(error) {
    const result=bodyFailure(error);
    return NextResponse.json({error:result.message},{status:result.status});
  }
  const approval=parseApproval(body);
  if(!approval)return NextResponse.json({error:"Décision, identifiant ou version invalide. Actualisez le relevé."},{status:400});
  const pool=database();
  if(!pool)return NextResponse.json({error:"Base non configurée."},{status:503});
  const client=await pool.connect().catch(()=>null);
  if(!client)return NextResponse.json({error:"Base inaccessible."},{status:503});
  try {
    await client.query("BEGIN");
    const shift=await client.query(
      "SELECT id FROM gs_shifts WHERE id=$1 AND tenant_id=$2 AND stopped_at IS NOT NULL FOR UPDATE",
      [approval.shiftId,session.tenant]);
    if(!shift.rowCount){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Quart terminé introuvable pour cette organisation."},{status:404});
    }
    // Every writer locks the completed shift first, even for its first review.
    // Read the append-only history in a new statement after waiting for that
    // lock. Checking status alone would miss an approve/revoke cycle.
    const history=await client.query(
      "SELECT count(*)::text AS version FROM gs_shift_approval_events WHERE tenant_id=$1 AND shift_id=$2",
      [session.tenant,approval.shiftId]);
    const reviewVersion=nextReviewVersion(history.rows[0].version);
    if(!reviewVersion||history.rows[0].version!==approval.expectedVersion){
      await client.query("ROLLBACK");
      return NextResponse.json({reason:"review_changed",error:"La vérification a changé. Actualisez le relevé avant de décider."},{status:409});
    }
    const old=await client.query("SELECT status FROM gs_shift_approvals WHERE tenant_id=$1 AND shift_id=$2 FOR UPDATE",[session.tenant,approval.shiftId]);
    if((old.rows[0]?.status||"unreviewed")===approval.status){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Ce quart possède déjà cet état."},{status:409});
    }
    if(approval.action==="revoke"&&!old.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({error:"Aucune approbation à retirer."},{status:409});
    }
    // now() would predate the waits for both locks. Take the time
    // of this statement, never going back before clock-out or the last review.
    // Pass it through RETURNING to keep PostgreSQL's full timestamp precision.
    const audit=await client.query(`
      WITH decision AS (
        INSERT INTO gs_shift_approvals AS previous(tenant_id,shift_id,status,reviewer_sub,updated_at)
        SELECT tenant_id,id,$3::text,$4::text,GREATEST(statement_timestamp(),stopped_at)
        FROM gs_shifts WHERE tenant_id=$1 AND id=$2 AND stopped_at IS NOT NULL
        ON CONFLICT(tenant_id,shift_id) DO UPDATE SET
          status=EXCLUDED.status, reviewer_sub=EXCLUDED.reviewer_sub,
          updated_at=GREATEST(previous.updated_at,EXCLUDED.updated_at)
        RETURNING tenant_id,shift_id,reviewer_sub,updated_at
      ), recorded AS (
        INSERT INTO gs_shift_approval_events(tenant_id,shift_id,reviewer_sub,action,note,created_at)
        SELECT tenant_id,shift_id,reviewer_sub,$5::text,$6::text,updated_at FROM decision
        RETURNING tenant_id,shift_id,reviewer_sub,action,created_at
      )
      INSERT INTO gs_audit(shift_id,tenant_id,actor_sub,action,at)
      SELECT shift_id,tenant_id,reviewer_sub,'timesheet.' || action,created_at FROM recorded`,
      [session.tenant,approval.shiftId,approval.status,session.sub,approval.action,approval.note]);
    // Each write consumes the preceding row. An incomplete chain must not
    // commit or return a new version to the supervisor.
    if(audit.rowCount!==1)throw new Error("Incomplete review history");
    await client.query("COMMIT");
    return NextResponse.json({ok:true,shiftId:shift.rows[0].id,status:approval.status,reviewVersion},
      {headers:{"Cache-Control":"private, no-store"}});
  }catch{
    await client.query("ROLLBACK").catch(()=>{});
    return NextResponse.json({error:"Décision de pointage indisponible."},{status:503});
  }finally{client.release();}
}
