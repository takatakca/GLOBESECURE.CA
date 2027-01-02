// Isolated CI integration test. NEVER point this at a production database.
import { spawn,spawnSync } from "node:child_process";
import { SignJWT } from "jose";
import pg from "pg";
import assert from "node:assert/strict";
import { createServiceView, createSupervisorView } from "../lib/service-view.mjs";
import { privateJsonHeaders } from "../lib/private-json.mjs";

const uri = process.env.DATABASE_URL;
const parsed = uri ? new URL(uri) : null;
if (process.env.GLOBESECURE_ALLOW_TEST_DB !== "true" || !parsed ||
    !["localhost","127.0.0.1"].includes(parsed.hostname) ||
    parsed.pathname !== "/globesecure_test") {
  throw new Error("Refusing to run against any non-local or non-disposable database");
}
const pool = new pg.Pool({connectionString:uri});
let server;
const base = "http://127.0.0.1:3078";
const secret = new TextEncoder().encode(process.env.SESSION_SECRET);
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function session(sub,tenant,role) {
  const jwt=await new SignJWT({sub,tenant,roles:[role],name:sub})
    .setProtectedHeader({alg:"HS256"}).setIssuer("globesecure.ca")
    .setAudience("globesecure-web").setIssuedAt().setExpirationTime("1h").sign(secret);
  return "__Host-gs_session="+jwt;
}
async function invoke(path,roleCookie,method="GET",body,extraHeaders={}) {
  return invokeRaw(path,roleCookie,method,body?JSON.stringify(body):undefined,extraHeaders);
}
async function invokeRaw(path,roleCookie,method,body,extraHeaders={}) {
  const response=await fetch(base+path,{
    method,
    headers:{"Cookie":roleCookie,"Origin":"https://globesecure.ca",...(body ? {"Content-Type":"application/json"}:{}),...extraHeaders},
    ...(body?{body}:{}),signal:AbortSignal.timeout(10000)
  });
  if(response.ok&&/^\/api\/(client|supervision)\/requests(?:[/?]|$)/.test(path)){
    assert.equal(privateJsonHeaders(response.headers),true,"expected complete non-cacheable service JSON");
    if(extraHeaders["X-Service-View"]){
      assert.equal(response.headers.get("X-Service-View"),extraHeaders["X-Service-View"]);
    }
  }
  const payload=await response.json();
  return {status:response.status,payload};
}
async function main() {
  // The same guarded, checksum-tracked migration runner that staging will use.
  const migrationEnv={...process.env,GLOBESECURE_DEPLOYMENT_ENV:"ci",GLOBESECURE_MIGRATE_ENABLED:"true",GLOBESECURE_BACKUP_VERIFIED:"true"};
  for(let attempt=0;attempt<2;attempt++){
    const run=spawnSync(process.execPath,["scripts/migrate-db.mjs","--apply"],{
      env:migrationEnv,encoding:"utf8",timeout:25000
    });
    if(run.status!==0)throw Error("Guarded migration run failed: "+(run.stderr||run.stdout).slice(-1000));
    assert.match(run.stdout,attempt===0?/APPLIED 011_patrol_schedule.sql/:/VERIFIED 011_patrol_schedule.sql/);
    console.log("Guarded migration pass "+(attempt+1)+" succeeded");
  }
  server=spawn(process.execPath,[".next/standalone/server.js"],{
    env:{...process.env,PORT:"3078",HOSTNAME:"127.0.0.1"},stdio:["ignore","pipe","pipe"]
  });
  server.stdout.on("data",()=>{});server.stderr.on("data",()=>{});
  let ready=false;
  for(let i=0;i<35;i++) {
    if(server.exitCode!==null)throw new Error("Standalone server exited early");
    try{const r=await fetch(base+"/api/health");if(r.ok){ready=true;break;}}catch{}
    await sleep(400);
  }
  assert.ok(ready,"standalone server not ready");
  const agentA=await session("agent-alpha","tenant-a","globesecure_agent");
  const agentB=await session("agent-beta","tenant-b","globesecure_agent");
  const adminA=await session("supervisor-alpha","tenant-a","globesecure_supervisor");
  const adminB=await session("supervisor-beta","tenant-b","globesecure_supervisor");
  const clientA=await session("client-alpha","tenant-a","globesecure_client");
  const clientB=await session("client-beta","tenant-b","globesecure_client");
  const clientC=await session("client-charlie","tenant-a","globesecure_client");
  const agentC=await session("agent-gamma","tenant-a","globesecure_agent");
  assert.equal((await invoke("/api/supervision/assignments",agentA)).status,403,"agents cannot supervise");
  assert.equal((await invoke("/api/agent/roster",agentA,"POST")).status,200,"agent A registers");
  assert.equal((await invoke("/api/agent/roster",agentB,"POST")).status,200,"agent B registers");
  const roster=await invoke("/api/supervision/assignments",adminA);
  assert.equal(roster.status,200);
  assert.deepEqual(roster.payload.roster.map(x=>x.agent_sub),["agent-alpha"],"must not leak other tenant roster");
  assert.equal((await invoke("/api/agent/roster",agentC,"POST")).status,200,"second agent registers in tenant A");
  // Sites are owned by their tenant; supervisors do not gain another tenant's sites.
  assert.equal((await invoke("/api/supervision/sites",agentA)).status,403);
  const siteResult=await invoke("/api/supervision/sites",adminA,"POST",{name:"Édifice Alpha",city:"Montréal"});
  assert.equal(siteResult.status,201,JSON.stringify(siteResult.payload));
  const siteA=siteResult.payload.site;
  assert.equal((await invoke("/api/supervision/sites",adminA,"POST",{name:"édifice alpha",city:"Montréal"})).status,409,"duplicate tenant site must be rejected");
  assert.equal((await invoke("/api/supervision/sites",adminB,"POST",{name:"Édifice Alpha",city:"Québec"})).status,201,"other tenant may have same site name");
  assert.deepEqual((await invoke("/api/supervision/sites",adminA)).payload.sites.map(item=>item.city),["Montréal"],"cross-tenant site must not leak");
  assert.equal((await invoke("/api/supervision/sites",adminB,"PATCH",{id:siteA.id,action:"setActive",active:false})).status,404,"cannot deactivate another tenant site");
  const begins=new Date(Date.now()+2*3600_000);
  begins.setUTCSeconds(0,0);
  const ends=new Date(begins.getTime()+6*3600_000);
  const payload={agentSub:"agent-alpha",title:"Sécurité du bâtiment",siteId:siteA.id,siteLabel:"FAUX LIBELLÉ FOURNI",startsAt:begins.toISOString(),endsAt:ends.toISOString()};
  assert.equal((await invoke("/api/supervision/assignments",adminB,"POST",payload)).status,404,"cross-tenant agent cannot be assigned");
  const otherTenantSite=await invoke("/api/supervision/assignments",adminB,"POST",{...payload,agentSub:"agent-beta"});
  assert.equal(otherTenantSite.status,404,"cross-tenant site cannot be used even for a local agent");
  const created=await invoke("/api/supervision/assignments",adminA,"POST",payload);
  assert.equal(created.status,201,JSON.stringify(created.payload));
  assert.equal(created.payload.assignment.site_label,"Édifice Alpha","server must derive site name from database");
  assert.equal((await invoke("/api/supervision/assignments",adminA,"POST",payload)).status,409,"overlapping hours denied");
  const revisedStarts=new Date(begins.getTime()+9*3600_000).toISOString();
  const revisedEnds=new Date(ends.getTime()+9*3600_000).toISOString();
  const reschedule={...payload,assignmentId:created.payload.assignment.id,title:"Surveillance du soir",startsAt:revisedStarts,endsAt:revisedEnds};
  assert.equal((await invoke("/api/supervision/assignments/reschedule",agentA,"POST",reschedule)).status,403,"agent cannot reschedule");
  assert.equal((await invoke("/api/supervision/assignments/reschedule",adminB,"POST",reschedule)).status,404,"cannot modify another tenant's assignment");
  const changed=await invoke("/api/supervision/assignments/reschedule",adminA,"POST",reschedule);
  assert.equal(changed.status,200,JSON.stringify(changed.payload));
  assert.equal(changed.payload.assignment.title,"Surveillance du soir");
  assert.equal(changed.payload.assignment.site_label,"Édifice Alpha","server must keep canonical site label");
  assert.equal(new Date(changed.payload.assignment.starts_at).toISOString(),revisedStarts);
  const changeHistory=await pool.query(
    "SELECT tenant_id,actor_sub,previous_values,current_values FROM gs_assignment_changes WHERE assignment_id=$1",
    [reschedule.assignmentId]);
  assert.equal(changeHistory.rowCount,1,"schedule edit must be appended to audit");
  assert.equal(changeHistory.rows[0].tenant_id,"tenant-a");
  assert.equal(changeHistory.rows[0].actor_sub,"supervisor-alpha");
  assert.equal(changeHistory.rows[0].current_values.title,"Surveillance du soir");
  assert.equal((await invoke("/api/supervision/assignments/history?id="+reschedule.assignmentId,agentA)).status,403,"agent cannot read supervisor change history");
  assert.equal((await invoke("/api/supervision/assignments/history?id="+reschedule.assignmentId,adminB)).status,404,"history is tenant-isolated");
  const history=await invoke("/api/supervision/assignments/history?id="+reschedule.assignmentId,adminA);
  assert.equal(history.status,200);
  assert.equal(history.payload.events.length,1);
  assert.equal(history.payload.events[0].current_values.title,"Surveillance du soir");
  const gammaSchedule={...payload,agentSub:"agent-gamma",title:"Garde en parallèle",startsAt:revisedStarts,endsAt:revisedEnds};
  const gammaCreated=await invoke("/api/supervision/assignments",adminA,"POST",gammaSchedule);
  assert.equal(gammaCreated.status,201,JSON.stringify(gammaCreated.payload));
  assert.equal((await invoke("/api/supervision/assignments/reschedule",adminA,"POST",{...reschedule,agentSub:"agent-gamma"})).status,409,"reassignment cannot double-book the new agent");
  assert.equal((await invoke("/api/agent/assignments",clientA)).status,403,"client cannot see agent private schedules");
  const assigned=await invoke("/api/agent/assignments",agentA);
  assert.equal(assigned.status,200);
  assert.equal(assigned.payload.assignments.length,1);
  assert.equal((await invoke("/api/agent/assignments",agentB)).payload.assignments.length,0,"agent B cannot see agent A");
  const id=created.payload.assignment.id;
  assert.equal((await invoke("/api/supervision/assignments",adminB,"PATCH",{id,action:"cancel"})).status,404,"cross-tenant cancellation denied");
  assert.equal((await invoke("/api/supervision/assignments",adminA,"PATCH",{id,action:"cancel"})).status,200);
  assert.equal((await invoke("/api/agent/assignments",agentA)).payload.assignments[0].status,"cancelled");
  const reassign=await invoke("/api/supervision/assignments/reschedule",adminA,"POST",{
    ...gammaSchedule,assignmentId:gammaCreated.payload.assignment.id,agentSub:"agent-alpha"
  });
  assert.equal(reassign.status,200,JSON.stringify(reassign.payload));
  assert.equal(reassign.payload.assignment.agent_sub,"agent-alpha");
  assert.equal((await invoke("/api/agent/assignments",agentC)).payload.assignments.length,0,"previous assignee no longer sees reassigned work");
  assert.equal((await invoke("/api/agent/assignments",agentA)).payload.assignments.length,2,"new assignee sees reassigned work");

  assert.equal((await invoke("/api/supervision/sites",adminA,"PATCH",{id:siteA.id,action:"setActive",active:false})).status,200);
  assert.equal((await invoke("/api/supervision/assignments",adminA,"POST",payload)).status,404,"inactive site cannot be assigned");
  assert.equal((await invoke("/api/supervision/sites",adminA,"PATCH",{id:siteA.id,action:"setActive",active:true})).status,200);
  // A random checkpoint code is revealed once and never included in lists.
  assert.equal((await invoke("/api/supervision/patrol",agentA)).status,403,"agent cannot create or inspect checkpoints");
  const createdPoint=await invoke("/api/supervision/patrol",adminA,"POST",{siteId:siteA.id,label:"Entrée principale"});
  assert.equal(createdPoint.status,201,JSON.stringify(createdPoint.payload));
  const code=createdPoint.payload.code;
  const pointId=createdPoint.payload.checkpoint.id;
  assert.match(code,/^[A-Za-z0-9_-]{32}$/);
  assert.equal("code_digest" in createdPoint.payload.checkpoint,false,"digest must not leak");
  const sitesWithPoints=await invoke("/api/supervision/patrol",adminA);
  assert.equal(sitesWithPoints.payload.checkpoints.length,1);
  assert.ok(!JSON.stringify(sitesWithPoints.payload).includes(code),"secret never reappears after creation");
  assert.equal((await invoke("/api/supervision/patrol",adminB)).payload.checkpoints.length,0);
  assert.equal((await invoke("/api/supervision/patrol",adminB,"PATCH",{id:pointId,active:false})).status,404,"other tenant cannot disable point");
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,409,"cannot check in without an active shift");
  assert.equal((await invoke("/api/agent/patrol",agentB,"POST",{code})).status,404,"other tenant cannot use checkpoint token");
  const patrolStart=new Date(Date.now()+60000);
  patrolStart.setUTCSeconds(0,0);
  const patrolEnd=new Date(patrolStart.getTime()+50*60000);
  const patrolAssignment=await invoke("/api/supervision/assignments",adminA,"POST",{
    agentSub:"agent-alpha",siteId:siteA.id,title:"Ronde bâtiment alpha",
    startsAt:patrolStart.toISOString(),endsAt:patrolEnd.toISOString()
  });
  assert.equal(patrolAssignment.status,201,JSON.stringify(patrolAssignment.payload));
  const patrolId=patrolAssignment.payload.assignment.id;
  const dueAt=new Date(patrolStart.getTime()+60_000).toISOString();
  const scheduled=await invoke("/api/supervision/patrol/schedule",adminA,"POST",{
    assignmentId:patrolId,checkpointId:pointId,dueAt,graceMinutes:15
  });
  assert.equal(scheduled.status,201,JSON.stringify(scheduled.payload));
  const planId=scheduled.payload.plan.id;
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA,"POST",{
    assignmentId:patrolId,checkpointId:pointId,dueAt,graceMinutes:15
  })).status,409,"cannot double-plan a checkpoint for one assignment");
  assert.equal((await invoke("/api/supervision/patrol/schedule",agentA)).status,403,"agent cannot supervise patrol");
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminB)).payload.plans.length,0,"supervisors isolated by tenant");
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminB,"POST",{
    assignmentId:patrolId,checkpointId:pointId,dueAt,graceMinutes:15
  })).status,404,"cannot plan another tenant's assignment");
  assert.equal((await invoke("/api/agent/patrol/schedule",clientA)).status,403,"client cannot see staff patrol schedule");
  assert.equal((await invoke("/api/agent/patrol/schedule",agentB)).payload.plans.length,0,"other tenant agent cannot read schedule");
  assert.equal((await invoke("/api/agent/patrol/schedule",agentC)).payload.plans.length,0,"same tenant agent without assignment cannot see schedule");
  assert.equal((await invoke("/api/agent/patrol/schedule",agentA)).payload.plans.length,1);
  const missingPoint=await invoke("/api/supervision/patrol",adminA,"POST",{siteId:siteA.id,label:"Sortie arrière"});
  assert.equal(missingPoint.status,201);
  const missingPlan=await invoke("/api/supervision/patrol/schedule",adminA,"POST",{
    assignmentId:patrolId,checkpointId:missingPoint.payload.checkpoint.id,dueAt,graceMinutes:5
  });
  assert.equal(missingPlan.status,201);
  const cancelPoint=await invoke("/api/supervision/patrol",adminA,"POST",{siteId:siteA.id,label:"Contrôle à annuler"});
  assert.equal(cancelPoint.status,201);
  const cancellable=await invoke("/api/supervision/patrol/schedule",adminA,"POST",{
    assignmentId:patrolId,checkpointId:cancelPoint.payload.checkpoint.id,dueAt,graceMinutes:15
  });
  assert.equal(cancellable.status,201);
  const cancelledId=cancellable.payload.plan.id;
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminB,"PATCH",{id:cancelledId,action:"cancel"})).status,404,"cross-tenant cancellation forbidden");
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA,"PATCH",{id:cancelledId,action:"cancel"})).status,200,"future patrol cancellation works");
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA,"PATCH",{id:cancelledId,action:"cancel"})).status,404,"double cancellation forbidden");

  // Exercise real clock-in and clock-out, then verify isolated time records.
  const loc={latitude:45.5,longitude:-73.6,accuracy:12};
  assert.equal((await invoke("/api/agent/shifts",agentA,"POST",{action:"start",consent:true,consentVersion:"2026-10-14",position:loc})).status,200);
  assert.equal((await invoke("/api/agent/patrol",clientA,"POST",{code})).status,403,"clients cannot perform patrols");
  const visit=await invoke("/api/agent/patrol",agentA,"POST",{code});
  assert.equal(visit.status,201,JSON.stringify(visit.payload));
  assert.equal(visit.payload.visit.label,"Entrée principale");
  const confirmed=await invoke("/api/supervision/patrol/schedule",adminA);
  const first=confirmed.payload.plans.find(p=>p.id===planId);
  assert.ok(first,JSON.stringify(confirmed.payload));
  assert.equal(first.display_status,"completed","same-tenant scheduled checkpoint is satisfied by valid scan");
  assert.equal((await invoke("/api/agent/patrol/schedule",agentA)).payload.plans.find(p=>p.id===planId)?.display_status,"completed");
  assert.equal(confirmed.payload.plans.find(p=>p.id===cancelledId)?.display_status,"cancelled");
  // In the disposable integration database only, simulate elapsed time so no real waits are required.
  await pool.query("UPDATE gs_patrol_schedule SET due_at=now()-interval '30 minutes' WHERE id=$1",[missingPlan.payload.plan.id]);
  const csvPatrol=await fetch(base+"/api/supervision/patrol/schedule?format=csv",{headers:{Cookie:adminA},signal:AbortSignal.timeout(10000)});
  assert.equal(csvPatrol.status,200);
  assert.match(csvPatrol.headers.get("content-type")||"",/text\/csv/);
  const patrolFile=await csvPatrol.text();
  assert.ok(patrolFile.includes("Entrée principale")&&patrolFile.includes("agent-alpha"));
  const otherCsv=await fetch(base+"/api/supervision/patrol/schedule?format=csv",{headers:{Cookie:adminB},signal:AbortSignal.timeout(10000)});
  assert.equal(otherCsv.status,200);
  assert.ok(!(await otherCsv.text()).includes("Entrée principale"),"cross-tenant CSV must remain private");
  assert.equal((await invoke("/api/supervision/patrol/schedule?format=xml",adminA)).status,400);
  const overdue=await invoke("/api/supervision/patrol/schedule",adminA);
  assert.equal(overdue.payload.plans.find(p=>p.id===missingPlan.payload.plan.id)?.display_status,"overdue","missing checkpoint must be flagged after grace period");
  assert.equal((await invoke("/api/agent/patrol/schedule",agentA)).payload.plans.find(p=>p.id===missingPlan.payload.plan.id)?.display_status,"overdue");
  assert.equal((await invoke("/api/supervision/patrol",adminA,"PATCH",{id:missingPoint.payload.checkpoint.id,active:false})).status,200);
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA)).payload.plans.find(p=>p.id===missingPlan.payload.plan.id)?.display_status,"suspended","inactive checkpoint must not trigger false overdue alert");
  assert.equal((await invoke("/api/supervision/patrol",adminA,"PATCH",{id:missingPoint.payload.checkpoint.id,active:true})).status,200);
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA)).payload.plans.find(p=>p.id===missingPlan.payload.plan.id)?.display_status,"overdue");


  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,409,"one visit per checkpoint per shift");
  assert.equal((await invoke("/api/agent/patrol",agentB)).payload.visits.length,0,"other tenant's agent cannot see visit");
  assert.equal((await invoke("/api/supervision/patrol",adminB)).payload.visits.length,0,"other tenant supervisor cannot see visits");
  assert.equal((await invoke("/api/supervision/patrol",adminA)).payload.visits.length,1);
  assert.equal((await invoke("/api/supervision/patrol",adminA,"PATCH",{id:pointId,active:false})).status,200);
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,404,"disabled code rejected");
  assert.equal((await invoke("/api/supervision/patrol",adminA,"PATCH",{id:pointId,active:true})).status,200);

  assert.equal((await invoke("/api/agent/shifts",agentA,"POST",{action:"stop"})).status,200);
  const mine=await invoke("/api/agent/timesheets",agentA);
  assert.equal(mine.status,200,JSON.stringify(mine.payload));
  assert.equal(mine.payload.entries.length,1);
  assert.equal((await invoke("/api/agent/timesheets",agentB)).payload.entries.length,0,"other tenant cannot see timesheets");
  assert.equal((await invoke("/api/supervision/timesheets",clientA)).status,403,"client cannot export staff hours");
  const adminReport=await invoke("/api/supervision/timesheets",adminA);
  assert.equal(adminReport.status,200);
  assert.equal(adminReport.payload.entries.length,1);
  assert.equal((await invoke("/api/supervision/timesheets",adminB)).payload.entries.length,0,"tenant B cannot inspect tenant A hours");
  const shiftId=mine.payload.entries[0].id;
  assert.equal(mine.payload.entries[0].review_status,"unreviewed");
  assert.equal((await invoke("/api/supervision/timesheets/approval",agentA,"POST",{shiftId,action:"approve"})).status,403);
  assert.equal((await invoke("/api/supervision/timesheets/approval",adminB,"POST",{shiftId,action:"approve"})).status,404,"cross-tenant approval denied");
  assert.equal((await invoke("/api/supervision/timesheets/approval",adminA,"POST",{shiftId,action:"approve",note:"Vérifié en CI"})).status,200);
  assert.equal((await invoke("/api/supervision/timesheets/approval",adminA,"POST",{shiftId,action:"approve"})).status,409,"duplicate decision denied");
  assert.equal((await invoke("/api/agent/timesheets",agentA)).payload.entries[0].review_status,"approved");
  assert.equal((await invoke("/api/supervision/timesheets/approval",adminA,"POST",{shiftId,action:"revoke",note:"Correction demandée"})).status,200);
  assert.equal((await invoke("/api/agent/timesheets",agentA)).payload.entries[0].review_status,"revoked");
  const events=await pool.query("SELECT action,tenant_id FROM gs_shift_approval_events WHERE shift_id=$1 ORDER BY id",[shiftId]);
  assert.deepEqual(events.rows.map(e=>e.action),["approve","revoke"],"approval history is append-only");
  assert.ok(events.rows.every(e=>e.tenant_id==="tenant-a"));
  const csv=await fetch(base+"/api/supervision/timesheets?format=csv",{headers:{Cookie:adminA},signal:AbortSignal.timeout(10000)});
  assert.equal(csv.status,200);
  assert.match(csv.headers.get("content-type")||"",/text\/csv/);
  const content=await csv.text();
  assert.ok(content.includes("agent-alpha"));
  assert.ok(!content.includes("agent-beta"));
  assert.equal((await invoke("/api/supervision/timesheets?start=1900-01-01&end=2026-10-15",adminA)).status,400);
  // Authenticated service requests: own creator visibility and tenant-bound triage.
  const requestBody={
    service:"chantiers",title:"Surveillance de chantier",
    description:"Veuillez prévoir un agent pendant les travaux de rénovation de la bâtisse.",
    consent:true,tenantId:"forged-tenant"
  };
  assert.equal((await invoke("/api/client/requests",agentA,"POST",requestBody)).status,403);
  assert.equal((await invoke("/api/client/requests",clientA,"POST",{...requestBody,consent:false})).status,400);
  // Last-value-wins decoding would turn both commands into valid writes.
  const repeatedConsent='{"cons\\u0065nt":false,'+JSON.stringify(requestBody).slice(1);
  assert.equal((await invokeRaw("/api/client/requests",clientA,"POST",repeatedConsent)).status,400);
  assert.equal((await invoke("/api/client/requests",clientA,"POST",requestBody,
    {"Content-Type":"application/json; charset=utf-8, application/json"})).status,415);
  for(const invalid of [
    {title:"  🎫🎫🎫  "},{description:"🎫".repeat(29)},
    {title:"Objet\u0000invalide"},{description:requestBody.description+"\uD800"}
  ]){
    assert.equal((await invoke("/api/client/requests",clientA,"POST",{...requestBody,...invalid})).status,400);
  }
  assert.deepEqual((await invoke("/api/client/requests",clientA)).payload.requests,[],
    "invalid text must not create a request or use a quota slot");
  const clientView=createServiceView({tenant:"tenant-a",sub:"client-alpha"});
  assert.ok(clientView);
  const viewHeaders={"X-Service-View":clientView};
  const receiptHeaders={...viewHeaders,"X-Request-Attempt":"0b842b24-c33c-401c-bb06-1647c7e36885"};
  for(const cookie of [clientB,clientC]){
    assert.equal((await invoke("/api/client/requests",cookie,"GET",undefined,viewHeaders)).status,403);
    assert.equal((await invoke("/api/client/requests",cookie,"POST",requestBody,viewHeaders)).status,403);
    assert.equal((await invoke("/api/client/requests/receipt",cookie,"GET",undefined,receiptHeaders)).status,403);
  }
  assert.equal((await invoke("/api/client/requests?timeline=1",clientA,"GET",undefined,viewHeaders)).status,200);
  assert.equal((await invoke("/api/client/requests/receipt",clientA,"GET",undefined,receiptHeaders)).status,200);
  const submitted=await invoke("/api/client/requests",clientA,"POST",requestBody,viewHeaders);
  assert.equal(submitted.status,201,JSON.stringify(submitted.payload));
  assert.deepEqual(Object.keys(submitted.payload),["request"],"legacy callers do not receive a new attempt key");
  const requestId=submitted.payload.request.id;
  assert.equal((await invoke("/api/client/requests",clientA)).payload.requests.length,1);
  assert.equal((await invoke("/api/client/requests",clientB)).payload.requests.length,0,"tenant B cannot see A request");
  assert.equal((await invoke("/api/client/requests",clientC)).payload.requests.length,0,"other client in same tenant cannot see A request");
  assert.equal((await invoke("/api/supervision/requests",adminB)).payload.requests.length,0,"tenant B supervisor must not see A requests");
  assert.equal((await invoke("/api/supervision/requests",adminA)).payload.requests.length,1);
  assert.equal((await invoke("/api/supervision/requests",clientA)).status,403);
  const reviewer={tenant:"tenant-a",sub:"supervisor-alpha"};
  const supervisorView=createSupervisorView(reviewer);
  assert.ok(supervisorView);
  const reviewHeaders={"X-Service-View":supervisorView};
  const secondReviewer=await session("supervisor-second",reviewer.tenant,"globesecure_supervisor");
  const queuePath="/api/supervision/requests";
  const statePath=queuePath+"/state";
  const acknowledge={id:requestId,action:"acknowledge"};
  const repeatedAction='{"action":"close",'+JSON.stringify(acknowledge).slice(1);
  assert.equal((await invokeRaw(queuePath,adminA,"PATCH",repeatedAction,reviewHeaders)).status,400);
  assert.equal((await invoke(queuePath,adminA,"PATCH",acknowledge,
    {...reviewHeaders,"Content-Type":"application/json; charset=windows-1252"})).status,415);
  for(const note of [null,{},false,["Note"],"Essai\u0000interne","Essai\uD800interne"]){
    assert.equal((await invoke(queuePath,adminA,"PATCH",{...acknowledge,note},reviewHeaders)).status,400);
  }
  for(const [cookie,tag] of [[adminB,supervisorView],[secondReviewer,supervisorView],[adminA,createServiceView(reviewer)]]){
    const headers={"X-Service-View":tag};
    assert.equal((await invoke(queuePath,cookie,"GET",undefined,headers)).status,403);
    assert.equal((await invoke(queuePath,cookie,"PATCH",acknowledge,headers)).status,403);
    assert.equal((await invoke(statePath,cookie,"GET",undefined,{...headers,"X-Service-Request":requestId})).status,403);
  }
  const visible=await invoke(queuePath+"?timeline=1",adminA,"GET",undefined,reviewHeaders);
  assert.equal(visible.status,200);
  assert.equal(visible.payload.requests[0].status,"submitted");
  assert.equal((await invoke("/api/supervision/requests",adminB,"PATCH",{id:requestId,action:"acknowledge"})).status,409,"cross-tenant update must fail");
  assert.equal((await invoke("/api/supervision/requests",adminA,"PATCH",{id:requestId,action:"close"})).status,409,"cannot close a request before acknowledgement");
  assert.equal((await invoke(queuePath,adminA,"PATCH",acknowledge,reviewHeaders)).status,200);
  const observed=await invoke(statePath,adminA,"GET",undefined,{...reviewHeaders,"X-Service-Request":requestId});
  assert.equal(observed.status,200);
  assert.equal(observed.payload.request.status,"acknowledged");
  assert.equal((await invoke("/api/supervision/requests",adminA,"PATCH",{id:requestId,action:"acknowledge"})).status,409,"no duplicate transitions");
  assert.equal((await invoke("/api/client/requests",clientA)).payload.requests[0].status,"acknowledged");
  assert.equal((await invoke(queuePath,secondReviewer,"PATCH",{id:requestId,action:"close"},reviewHeaders)).status,403);
  assert.equal((await invoke(queuePath,adminA,"PATCH",{id:requestId,action:"close"},reviewHeaders)).status,200);
  assert.equal((await invoke("/api/client/requests",clientA)).payload.requests[0].status,"closed");
  const requestEvents=await pool.query("SELECT action,tenant_id,actor_sub FROM gs_client_request_events WHERE request_id=$1 ORDER BY id",[requestId]);
  assert.deepEqual(requestEvents.rows.map(e=>e.action),["acknowledge","close"],"request lifecycle must be append-only");
  assert.ok(requestEvents.rows.every(e=>e.tenant_id==="tenant-a"));
  assert.ok(requestEvents.rows.every(e=>e.actor_sub===reviewer.sub));
  // Persistent quota: first request plus nine additional submissions is allowed,
  // but an eleventh request by the same TAKATAK identity is refused.
  for(let n=0;n<9;n++){
    const extra=await invoke("/api/client/requests",clientA,"POST",{...requestBody,title:"Demande supplémentaire "+n});
    assert.equal(extra.status,201,JSON.stringify(extra.payload));
  }
  assert.equal((await invoke("/api/client/requests",clientA,"POST",requestBody)).status,429,"durable 24h quota must reject request 11");
  {
    // Exercise silent trigger suppression without changing any migrated table or sequence.
    const {insertServiceRequest,transitionServiceRequest}=await import("../lib/service-journal.mjs");
    const tenant="tenant-journal",author={tenant,sub:"journal-author"},reviewer={tenant,sub:"journal-reviewer"};
    const id="123e4567-e89b-42d3-a456-426614174010";
    const {service,title,description}=requestBody;
    const decision={id,from:"submitted",status:"acknowledged",action:"acknowledge",note:"Synthetic internal note"};
    const conn=await pool.connect();
    try{
      await conn.query("BEGIN");
      await conn.query(`
        SET LOCAL search_path TO pg_temp,pg_catalog;
        CREATE TEMP TABLE gs_client_requests(
          id uuid PRIMARY KEY,tenant_id text,author_sub text,service text,title text,description text,
          status text DEFAULT 'submitted',reviewer_sub text,created_at timestamptz,updated_at timestamptz);
        CREATE TEMP TABLE gs_client_request_events(
          id bigserial,tenant_id text,request_id uuid,actor_sub text,action text,internal_note text,created_at timestamptz);
        CREATE TEMP TABLE gs_audit(id bigserial,tenant_id text,actor_sub text,action text,at timestamptz);
        CREATE FUNCTION pg_temp.suppress_log() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN RETURN NULL; END; $$;
        CREATE FUNCTION pg_temp.offset_audit() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN NEW.at := NEW.at + interval '1 microsecond'; RETURN NEW; END; $$`);
      const insert=()=>insertServiceRequest(conn,author,{service,title,description},id);
      const transition=()=>transitionServiceRequest(conn,reviewer,decision);
      async function incomplete(table,operation,trigger="suppress_log"){
        await conn.query("SAVEPOINT before_suppression");
        await conn.query(`CREATE TRIGGER omit_log BEFORE INSERT ON pg_temp.${table}
          FOR EACH ROW EXECUTE FUNCTION pg_temp.${trigger}()`);
        await assert.rejects(operation,/Incomplete (request|decision) journal/);
        // A SQL error would have aborted the transaction. The helper must detect
        // a successful statement with an incomplete journal and let us roll it back.
        await conn.query("SELECT 1");
        await conn.query("ROLLBACK TO SAVEPOINT before_suppression");
        await conn.query("RELEASE SAVEPOINT before_suppression");
      }
      await incomplete("gs_client_requests",insert);
      await incomplete("gs_audit",insert);
      await incomplete("gs_audit",insert,"offset_audit");
      const submitted=await insert();
      const created=(await conn.query("SELECT created_at FROM pg_temp.gs_client_requests WHERE id=$1",[id])).rows[0];
      assert.deepEqual(submitted,{id,service,title,description,status:"submitted",
        created_at:created.created_at,updated_at:created.created_at});
      await incomplete("gs_client_request_events",transition);
      await incomplete("gs_audit",transition);
      await incomplete("gs_audit",transition,"offset_audit");
      const acknowledged=await transition();
      const events=await conn.query("SELECT request_id,action,created_at FROM pg_temp.gs_client_request_events");
      assert.deepEqual(events.rows,[{request_id:id,action:"acknowledge",created_at:acknowledged.updated_at}]);
      assert.deepEqual(acknowledged,{id,status:"acknowledged",updated_at:events.rows[0].created_at});
      await conn.query(`INSERT INTO pg_temp.gs_client_requests(id,tenant_id,author_sub,created_at)
        SELECT gen_random_uuid(),$1,$2,statement_timestamp() FROM generate_series(1,9)`,[tenant,author.sub]);
      assert.equal(await insertServiceRequest(conn,author,{service,title,description},null),null);
      const audit=await conn.query("SELECT action FROM pg_temp.gs_audit ORDER BY id");
      assert.deepEqual(audit.rows.map(row=>row.action),["request.submit","request.acknowledge"]);
    }finally{
      try{await conn.query("ROLLBACK");}finally{conn.release();}
    }
  }
  {
    const tenant="tenant-request-locks",author="waiting-author",reviewer="waiting-reviewer";
    const client=await session(author,tenant,"globesecure_client");
    const supervisor=await session(reviewer,tenant,"globesecure_supervisor");
    let id;
    for(const [action,status] of [["submit","submitted"],["acknowledge","acknowledged"],["close","closed"]]){
      const creating=action==="submit";
      const blocker=await pool.connect();
      let pending,fence;
      try{
        await blocker.query("BEGIN");
        if(creating){
          await blocker.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[tenant,author]);
        }else{
          const locked=await blocker.query("SELECT id FROM gs_client_requests WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[tenant,id]);
          assert.equal(locked.rowCount,1);
        }
        pending=(creating?invoke("/api/client/requests",client,"POST",requestBody):
          invoke("/api/supervision/requests",supervisor,"PATCH",{id,action})).catch(error=>({error}));
        // A single row-lock waiter waits on our transaction ID. Observe the
        // actual dependency before moving the test clock boundary or unlocking.
        const deadline=performance.now()+5000;
        for(;;){
          const {rows:[{waiting}]}=await blocker.query(`
            SELECT EXISTS(SELECT 1 FROM pg_locks w WHERE NOT w.granted AND w.locktype=$1
              AND pg_backend_pid()=ANY(pg_blocking_pids(w.pid))) AS waiting`,
            [creating?"advisory":"transactionid"]);
          if(waiting)break;
          assert.ok(performance.now()<deadline,action+" did not wait on the fixture lock");
          await sleep(10);
        }
        // The tenth fixture counts at the waiting transaction's start, but
        // expires before the author lock is released. Exactly one slot opens.
        if(creating)await blocker.query(`
          INSERT INTO gs_client_requests(tenant_id,author_sub,service,title,description,created_at)
          SELECT $1,$2,'chantiers','Waiting fixture '||n,'Synthetic request for a scheduled site visit.',
            statement_timestamp()-CASE WHEN n=10 THEN interval '24 hours' ELSE interval '1 hour' END
          FROM generate_series(1,10) AS series(n)`,[tenant,author]);
        fence=(await blocker.query("SELECT clock_timestamp()::text AS instant")).rows[0].instant;
        await blocker.query("COMMIT");
      }catch(error){
        await blocker.query("ROLLBACK").catch(()=>{});
        await pending;
        throw error;
      }finally{blocker.release();}
      const result=await pending;
      if(result.error)throw result.error;
      assert.equal(result.status,creating?201:200,action);
      if(creating)id=result.payload.request.id;
      assert.equal(result.payload.request.id,id);
      // Keep PostgreSQL microseconds for every equality and the quota window.
      const {rows}=await pool.query(`
        SELECT r.status,r.updated_at,r.updated_at >= $4::timestamptz AS after_wait,r.updated_at=a.at AS audited,
          CASE WHEN $3='submit' THEN r.created_at=r.updated_at ELSE e.created_at=r.updated_at END AS recorded,
          (SELECT count(*)::int FROM gs_client_requests q WHERE q.tenant_id=r.tenant_id
            AND q.author_sub=r.author_sub AND q.created_at>=r.created_at-interval '24 hours') AS used
        FROM gs_client_requests r
        JOIN gs_audit a ON a.tenant_id=r.tenant_id AND a.actor_sub=$5 AND a.action='request.'||$3
        LEFT JOIN gs_client_request_events e ON e.tenant_id=r.tenant_id AND e.request_id=r.id
          AND e.actor_sub=$5 AND e.action=$3
        WHERE r.tenant_id=$1 AND r.id=$2 AND r.author_sub=$6`,[tenant,id,action,fence,creating?author:reviewer,author]);
      assert.deepEqual(rows,[{status,updated_at:new Date(result.payload.request.updated_at),
        after_wait:true,audited:true,recorded:true,used:10}],action);
      assert.equal(result.payload.request.updated_at,rows[0].updated_at.toISOString());
      if(creating)assert.equal(result.payload.request.created_at,result.payload.request.updated_at);
    }
  }
  {
    const tenant="tenant-retry",author="retry-author",path="/api/client/requests";
    const client=await session(author,tenant,"globesecure_client");
    const supervisor=await session("retry-reviewer",tenant,"globesecure_supervisor");
    const attemptId="0b842b24-c33c-401c-bb06-1647c7e36885";
    const submit=(changes={},cookie=client)=>invoke(path,cookie,"POST",{...requestBody,attemptId,...changes});
    const receipt=(cookie=client,key=attemptId,query="")=>invoke(path+"/receipt"+query,cookie,"GET",undefined,
      key===null?{}:{"X-Request-Attempt":key});
    const checkReceipt=async(cookie,request)=>{
      const result=await receipt(cookie,attemptId.toUpperCase());
      assert.deepEqual(result,{status:200,payload:{attemptId,request}});
      if(request)assert.deepEqual(Object.keys(result.payload.request).sort(),
        ["created_at","description","id","service","status","title","updated_at"]);
    };
    await checkReceipt(client,null);
    for(const key of [null,"","bad",attemptId.replace("-401c-","-101c-"),attemptId+", "+attemptId]){
      assert.equal((await receipt(client,key)).status,400);
    }
    assert.equal((await receipt(client,attemptId,"?timeline=1")).status,400);
    assert.equal((await receipt(supervisor)).status,403);
    for(const invalid of [null,"",123,[attemptId],attemptId.replace("-401c-","-101c-")]){
      assert.equal((await submit({attemptId:invalid})).status,400);
    }
    // Leave exactly one slot today. A request older than 24 hours must not consume it.
    await pool.query(`
      INSERT INTO gs_client_requests(tenant_id,author_sub,service,title,description,created_at)
      SELECT $1,$2,'chantiers','Fixture '||n,'Synthetic request for a scheduled site visit.',
        now()-CASE WHEN n=10 THEN interval '25 hours' ELSE interval '1 hour' END
      FROM generate_series(1,10) AS series(n)`,[tenant,author]);
    const race=await Promise.all([submit(),submit({
      title:"  "+requestBody.title,description:requestBody.description+"  "
    })]);
    const [retry,created]=race.sort((a,b)=>a.status-b.status);
    assert.equal(created.status,201);
    assert.equal(created.payload.attemptId,attemptId);
    const {request}=created.payload;
    assert.equal(request.title,requestBody.title);
    assert.equal(request.description,requestBody.description);
    assert.deepEqual(retry,{status:200,payload:{replayed:true,request,attemptId}});
    await checkReceipt(client,request);
    const state=(cookie=supervisor,key=request.id,query="")=>invoke("/api/supervision/requests/state"+query,
      cookie,"GET",undefined,key===null?{}:{"X-Service-Request":key});
    const checkState=async(status,updated_at)=>{
      assert.deepEqual(await state(),{status:200,payload:{request:{id:request.id,status,updated_at}}});
    };
    await checkState("submitted",request.updated_at);
    for(const key of [null,"","invalid",request.id+", "+request.id]){
      assert.equal((await state(supervisor,key)).status,400);
    }
    assert.equal((await state(supervisor,request.id,"?timeline=1")).status,400);
    for(const cookie of [client,await session("retry-agent",tenant,"globesecure_agent")]){
      assert.equal((await state(cookie)).status,403);
    }
    const hiddenState={status:200,payload:{request:null}};
    assert.deepEqual(await state(supervisor,attemptId),hiddenState);
    assert.deepEqual(await state(await session("retry-reviewer","tenant-retry-other","globesecure_supervisor")),hiddenState);
    assert.equal((await submit({attemptId:attemptId.toUpperCase()})).payload.attemptId,attemptId);
    for(const cookie of [client,supervisor]){
      const list=await invoke(cookie===client?path:"/api/supervision/requests",cookie);
      assert.equal(list.status,200);
      assert.equal(JSON.stringify(list.payload).includes(attemptId),false,"attempt keys stay out of queue listings");
    }
    assert.equal((await submit({attemptId:"39880d7b-a56a-4afa-b54f-b5fdb443b916"})).status,429);
    assert.equal((await submit({consent:false})).status,400,"replay still requires consent");
    for(const change of [{service:"sante"},{title:"Different title"},{description:"Different details for this synthetic request."}]){
      const conflict=await submit(change);
      assert.equal(conflict.status,409);
      const body=JSON.stringify(conflict.payload);
      for(const value of [request.title,request.description,request.id,...Object.values(change)])assert.ok(!body.includes(value));
    }
    for(const [action,status] of [["acknowledge","acknowledged"],["close","closed"]]){
      const decide=()=>invoke("/api/supervision/requests",supervisor,"PATCH",{id:request.id,action,note:"Private fixture"});
      const saved=await decide();
      assert.equal(saved.status,200);
      await checkState(status,saved.payload.request.updated_at);
      assert.equal((await decide()).status,409);
      await checkState(status,saved.payload.request.updated_at);
    }
    const journal=await pool.query(`
      SELECT (SELECT count(*)::int FROM gs_client_request_events WHERE tenant_id=$1 AND request_id=$2) AS events,
             (SELECT count(*)::int FROM gs_audit WHERE tenant_id=$1) AS audits`,[tenant,request.id]);
    assert.deepEqual(journal.rows[0],{events:2,audits:3},"state reads and conflicts create no events or audit entries");
    const closed=await submit();
    assert.equal(closed.status,200);
    assert.equal(closed.payload.replayed,true);
    assert.equal(closed.payload.attemptId,attemptId);
    assert.equal(closed.payload.request.id,request.id);
    assert.equal(closed.payload.request.status,"closed");
    await checkReceipt(client,closed.payload.request);
    const ids=new Set([request.id]);
    for(const [sub,org] of [["retry-peer",tenant],[author,"tenant-retry-other"]]){
      const other=await session(sub,org,"globesecure_client");
      await checkReceipt(other,null);
      const independent=await submit({},other);
      assert.equal(independent.status,201);
      await checkReceipt(other,independent.payload.request);
      ids.add(independent.payload.request.id);
    }
    assert.equal(ids.size,3);
    await checkReceipt(client,closed.payload.request);
    const counts=await pool.query(`
      SELECT (SELECT count(*)::int FROM gs_client_requests WHERE tenant_id=$1 AND author_sub=$2) AS requests,
             (SELECT count(*)::int FROM gs_audit WHERE tenant_id=$1 AND actor_sub=$2 AND action='request.submit') AS audits`,
      [tenant,author]);
    assert.deepEqual(counts.rows[0],{requests:11,audits:1},"ten fixtures plus one audited submission");
  }
  {
    const tenant="tenant-queues",author="queue-author";
    const client=await session(author,tenant,"globesecure_client");
    const supervisor=await session("queue-reviewer",tenant,"globesecure_supervisor");
    // Six requests per author per day. Both page limits land inside a timestamp tie.
    const {rows}=await pool.query(`
      INSERT INTO gs_client_requests(tenant_id,author_sub,service,title,description,status,reviewer_sub,created_at)
      SELECT CASE WHEN n=207 THEN 'tenant-queues-other' ELSE $1 END,
        CASE WHEN n<=204 AND n%2=0 THEN 'queue-peer' ELSE $2 END,
        CASE WHEN n IN (1,2) THEN 'sante' ELSE 'chantiers' END,
        'Request '||n,'Synthetic request for a scheduled site visit.',
        CASE n WHEN 205 THEN 'acknowledged' WHEN 206 THEN 'closed' ELSE 'submitted' END,
        CASE WHEN n IN (205,206) THEN 'queue-reviewer' END,
        date_trunc('second',now())+interval '500 microseconds'-(2+(n-1)/12)*interval '1 day'
      FROM generate_series(1,207) AS series(n)
      RETURNING tenant_id,id,author_sub,service,title,description,status,created_at,updated_at`,[tenant,author]);
    const foreign=rows.find(r=>r.tenant_id!==tenant);
    const local=rows.filter(r=>r.tenant_id===tenant).sort((a,b)=>b.created_at-a.created_at||b.id.localeCompare(a.id));
    for(const [role,cookie,limit] of [["client",client,100],["supervision",supervisor,200]]){
      const queue=query=>invoke("/api/"+role+"/requests"+query,cookie);
      const visible=local.filter(r=>role==="supervision"||r.author_sub===author)
        .map(r=>({
          id:r.id,service:r.service,title:r.title,description:r.description,status:r.status,
          ...(role==="supervision"?{author_sub:r.author_sub}:{}),
          created_at:r.created_at.toISOString(),updated_at:r.updated_at.toISOString()
        }));
      assert.equal(visible.length,role==="client"?104:206);
      // These imported requests have no events, even the acknowledged and closed ones.
      const checkPage=async(query,requests,next_after)=>{
        assert.deepEqual(await queue(query),{status:200,payload:{requests,next_after}});
        const timeline=await queue(query+(query?"&":"?")+"timeline=1");
        assert.deepEqual(timeline,{status:200,payload:{
          requests:requests.map(r=>({...r,acknowledged_at:null,closed_at:null})),next_after
        }});
      };
      for(const status of [null,"submitted","acknowledged","closed"]){
        const expected=visible.filter(r=>!status||r.status===status);
        const query=status?"?status="+status:"";
        const next=expected.length>limit?expected[limit-1].id:null;
        await checkPage(query,expected.slice(0,limit),next);
        if(next)await checkPage(query+(query?"&":"?")+"after="+next,expected.slice(limit),null);
      }
      const health=visible.filter(r=>r.service==="sante");
      assert.equal(health.length,role==="client"?1:2);
      await checkPage("?service=sante",health,null);
      await checkPage("?service=sante&status=closed",[],null);
      const filter="?service=chantiers&status=submitted";
      const submitted=visible.filter(r=>r.service==="chantiers"&&r.status==="submitted");
      assert.ok(submitted.length>limit);
      const boundary=submitted[limit-1].id;
      await checkPage(filter,submitted.slice(0,limit),boundary);
      await checkPage(filter+"&after="+boundary,submitted.slice(limit),null);
      for(const anchor of [health[0].id,foreign.id,visible.find(r=>r.status==="closed").id]){
        assert.equal((await queue(filter+"&timeline=1&after="+anchor)).status,404);
      }
      if(role==="client"){
        const peer=local.find(r=>r.service==="sante"&&r.author_sub!==author);
        assert.equal((await queue("?service=sante&after="+peer.id)).status,404);
      }
      for(const query of ["?service=","?service=unknown","?service=SANTE","?service=sante&service=sante",
        filter+"&%73ervice=sante"])assert.equal((await queue(query)).status,400,role+query);
      const exact=await queue("?after="+visible.at(-limit-1).id);
      assert.equal(exact.status,200);
      assert.deepEqual(exact.payload,{requests:visible.slice(-limit),next_after:null});
      const cursor=visible[0].id;
      assert.equal((await queue("?after="+foreign.id)).status,404,"same author in another tenant");
      assert.equal((await queue("?status=closed&after="+cursor)).status,404,"cursor outside selected status");
      if(role==="client")assert.equal((await queue("?after="+local.find(r=>r.author_sub!==author).id)).status,404);
      for(const query of ["?status=unknown","?after=bad","?other=1","?status=closed&status=closed","?after="+cursor+"&after="+cursor,
        "?timeline=","?timeline=0","?timeline=true","?timeline=01","?timeline=1&timeline=1"])
        assert.equal((await queue(query)).status,400,role+query);
    }
    // A reviewer moves the client's last visible submitted item into treatment.
    const history="/api/client/requests";
    const pending=(await invoke(history+"?status=submitted",client)).payload;
    const movedId=pending.next_after;
    assert.ok(movedId);
    const decision=await invoke("/api/supervision/requests",supervisor,"PATCH",{
      id:movedId,action:"acknowledge",note:"Review fixture only"
    });
    assert.equal(decision.status,200);
    assert.equal((await invoke(history+"?status=submitted&after="+movedId,client)).status,404);
    const checkTransition=async status=>{
      const {rows:events}=await pool.query(
        "SELECT action,created_at FROM gs_client_request_events WHERE tenant_id=$1 AND request_id=$2 ORDER BY id",[tenant,movedId]);
      assert.deepEqual(events.map(e=>e.action),status==="closed"?["acknowledge","close"]:["acknowledge"]);
      const dates={acknowledged_at:events[0].created_at.toISOString(),closed_at:events[1]?.created_at.toISOString()??null};
      for(const [role,cookie] of [["client",client],["supervision",supervisor]]){
        const url="/api/"+role+"/requests?status="+status;
        const plain=await invoke(url,cookie);
        const timeline=await invoke(url+"&timeline=1",cookie);
        assert.equal(plain.status,200);
        assert.equal(timeline.status,200);
        const entry=plain.payload.requests.find(r=>r.id===movedId);
        assert.equal(entry?.status,status);
        assert.deepEqual(Object.keys(entry).sort(),[...(role==="supervision"?["author_sub"]:[]),
          "created_at","description","id","service","status","title","updated_at"]);
        assert.deepEqual(timeline.payload,{next_after:null,requests:plain.payload.requests.map(r=>({
          ...r,...(r.id===movedId?dates:{acknowledged_at:null,closed_at:null})
        }))});
        assert.doesNotMatch(JSON.stringify(timeline.payload),/Review fixture only|queue-reviewer/);
      }
    };
    await checkTransition("acknowledged");
    const closing=await invoke("/api/supervision/requests",supervisor,"PATCH",{
      id:movedId,action:"close",note:"Review fixture only"
    });
    assert.equal(closing.status,200);
    await checkTransition("closed");
    for(const [sub,org] of [["queue-peer",tenant],[author,"tenant-queues-other"]]){
      const other=await session(sub,org,"globesecure_client");
      const hidden=await invoke(history+"?timeline=1&status=closed",other);
      assert.deepEqual(hidden,{status:200,payload:{requests:[],next_after:null}});
    }
  }
  {
    const tenant="tenant-queue-days",author="day-author";
    const client=await session(author,tenant,"globesecure_client");
    const supervisor=await session("day-reviewer",tenant,"globesecure_supervisor");
    // Explicit UTC bounds for the 23- and 25-hour Montréal days, independent of the database time zone.
    for(const [day,start,end] of [
      ["2024-03-10","2024-03-10T05:00:00Z","2024-03-11T04:00:00Z"],
      ["2024-11-03","2024-11-03T04:00:00Z","2024-11-04T05:00:00Z"],
    ]){
      const {rows}=await pool.query(`
        INSERT INTO gs_client_requests(tenant_id,author_sub,service,title,description,status,reviewer_sub,created_at)
        SELECT CASE WHEN label='Foreign' THEN 'tenant-queue-days-other' ELSE $1 END,
          CASE WHEN label='Other author' THEN 'day-peer' ELSE $2 END,
          CASE WHEN label='Other service' THEN 'sante' ELSE 'chantiers' END,
          label,'Synthetic request for a scheduled site visit.',
          CASE WHEN label='Closed' THEN 'closed' ELSE 'submitted' END,
          CASE WHEN label='Closed' THEN 'day-reviewer' END,instant
        FROM (VALUES
          ('Prior',$3::timestamptz-interval '1 millisecond'),('Start',$3::timestamptz),
          ('Other author',$3::timestamptz+interval '90 minutes'),('Foreign',$3::timestamptz+interval '2 hours'),
          ('Other service',$3::timestamptz+interval '150 minutes'),('Closed',$3::timestamptz+interval '3 hours'),
          ('Final',$4::timestamptz-interval '1 millisecond'),('Following',$4::timestamptz)
        ) AS fixture(label,instant)
        RETURNING id,author_sub,service,title,description,status,created_at,updated_at`,[tenant,author,start,end]);
      const byTitle=Object.fromEntries(rows.map(row=>[row.title,row]));
      for(const [role,cookie] of [["client",client],["supervision",supervisor]]){
        const queue=query=>invoke("/api/"+role+"/requests?"+query,cookie);
        const visible=role==="client"?["Final","Start"]:["Final","Other author","Start"];
        const expected=(titles,timeline=false)=>({status:200,payload:{next_after:null,requests:titles.map(title=>{
          const {author_sub,created_at,updated_at,...entry}=byTitle[title];
          return {...entry,...(role==="supervision"?{author_sub}:{}),
            created_at:created_at.toISOString(),updated_at:updated_at.toISOString(),
            ...(timeline?{acknowledged_at:null,closed_at:null}:{})};
        })}});
        assert.deepEqual(await queue("day="+day),expected(["Final","Closed","Other service",...visible.slice(1)]));
        const filter="day="+day+"&service=chantiers&status=submitted&timeline=1";
        assert.deepEqual(await queue(filter),expected(visible,true));
        assert.deepEqual(await queue(filter+"&after="+byTitle.Final.id),expected(visible.slice(1),true));
        for(const title of ["Prior","Following","Foreign",...(role==="client"?["Other author"]:[])]){
          assert.equal((await queue(filter+"&after="+byTitle[title].id)).status,404,role+" "+title);
        }
        for(const bad of ["day=","day=2024-02-30","day=2024-3-10","day="+day+"&%64ay="+day]){
          assert.equal((await queue(bad)).status,400,bad);
        }
      }
    }
  }
  // A second agent in the SAME tenant also needs an actual assignment at the checkpoint site.
  const gammaClock=await invoke("/api/agent/shifts",agentC,"POST",{action:"start",consent:true,consentVersion:"2026-10-14",position:loc});
  assert.equal(gammaClock.status,200,JSON.stringify(gammaClock.payload));
  assert.equal((await invoke("/api/agent/patrol",agentC,"POST",{code})).status,403,"same-tenant but unassigned agent must not scan");
  assert.equal((await invoke("/api/agent/shifts",agentC,"POST",{action:"stop"})).status,200);
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,409,"stopped shift cannot scan");
  const stored=await pool.query("SELECT code_digest FROM gs_patrol_checkpoints WHERE tenant_id=$1 AND id=$2",["tenant-a",pointId]);
  assert.equal(stored.rowCount,1);
  assert.notEqual(stored.rows[0].code_digest,code,"plaintext checkpoint secret must not be stored");
  assert.equal((await invoke("/api/supervision/patrol",adminB,"PATCH",{id:pointId,action:"rotate"})).status,404,"another tenant cannot rotate the marker");
  const rotated=await invoke("/api/supervision/patrol",adminA,"PATCH",{id:pointId,action:"rotate"});
  assert.equal(rotated.status,200,JSON.stringify(rotated.payload));
  const updatedCode=rotated.payload.code;
  assert.match(updatedCode,/^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(updatedCode,code,"rotation must invalidate original marker");
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,404,"old code must be invalid after rotation");
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code:updatedCode})).status,409,"new code is recognized but stopped shift cannot visit");
  const postRotation=await invoke("/api/supervision/patrol",adminA);
  assert.equal(postRotation.payload.visits.length,1,"old visits must survive marker rotation");
  assert.ok(!JSON.stringify(postRotation.payload).includes(updatedCode),"rotated code must not be retrievable via GET");
  const auditRotation=await pool.query("SELECT 1 FROM gs_audit WHERE tenant_id=$1 AND action='patrol.checkpoint.rotate'",["tenant-a"]);
  assert.equal(auditRotation.rowCount,1,"rotation audited");

  console.log("Integration passed: roles, tenant isolation, assignments, patrol checkpoint scans, approval and client requests.");
}
try {await main();}
finally {
  if(server){server.kill("SIGTERM");await sleep(200);}
  await pool.end();
}
