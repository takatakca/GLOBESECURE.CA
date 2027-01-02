// Isolated CI integration test. NEVER point this at a production database.
import { spawn,spawnSync } from "node:child_process";
import { SignJWT } from "jose";
import pg from "pg";
import assert from "node:assert/strict";
import { validPatrolAssignments } from "../lib/patrol-assignments.mjs";
import { validPatrolPointPage, validCheckpointPage, validPointSites } from "../lib/patrol-point-page.mjs";
import { checkpointReceipt } from "../lib/checkpoint-receipt.mjs";
import { validPatrolVisitPage } from "../lib/patrol-visit-page.mjs";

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
async function invoke(path,roleCookie,method="GET",body) {
  const response=await fetch(base+path,{
    method,
    headers:{"Cookie":roleCookie,"Origin":"https://globesecure.ca",...(body ? {"Content-Type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)
  });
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
  const versionPattern=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
  const initialVersion=createdPoint.payload.checkpoint.version;
  assert.equal(checkpointReceipt({method:"POST",body:{siteId:siteA.id,label:"Entrée principale"},siteName:siteA.name},
    createdPoint.status,createdPoint.payload)?.kind,"issued");
  assert.match(initialVersion,versionPattern);
  assert.equal(createdPoint.payload.checkpoint.site_name,siteA.name);
  assert.equal(createdPoint.payload.checkpoint.site_active,true);
  assert.match(code,/^[A-Za-z0-9_-]{32}$/);
  assert.equal("code_digest" in createdPoint.payload.checkpoint,false,"digest must not leak");
  const sitesWithPoints=await invoke("/api/supervision/patrol",adminA);
  assert.equal(sitesWithPoints.payload.checkpoints.length,1);
  assert.equal(sitesWithPoints.payload.checkpoints[0].version,initialVersion);
  assert.equal(sitesWithPoints.payload.checkpoints[0].site_active,true);
  assert.ok(!JSON.stringify(sitesWithPoints.payload).includes(code),"secret never reappears after creation");
  assert.equal((await invoke("/api/supervision/patrol",adminB)).payload.checkpoints.length,0);
  const patchPoint=(body,cookie=adminA)=>invoke("/api/supervision/patrol",cookie,"PATCH",body);
  const editSnapshot=({id,version,site_active})=>({id,version,siteActive:site_active});
  const initialEdit=editSnapshot(createdPoint.payload.checkpoint);
  const togglePoint=async(previous,active,cookie=adminA)=>{
    assert.match(previous.version,versionPattern);
    const result=await patchPoint({...editSnapshot(previous),active},cookie);
    assert.equal(result.status,200);
    assert.deepEqual(checkpointReceipt({method:"PATCH",previous,body:{...editSnapshot(previous),active}},
      result.status,result.payload),{kind:"updated"});
    assert.doesNotMatch(JSON.stringify(result.payload),/"(?:code|code_digest)":/);
    const point=result.payload.checkpoint;
    assert.equal(point.id,previous.id);
    assert.equal(point.active,active);
    assert.equal(point.site_name,previous.site_name);
    assert.equal(point.site_active,previous.site_active);
    assert.match(point.version,versionPattern);
    assert.notEqual(point.version,previous.version);
    return point;
  };
  for(const change of [{active:false},{action:"rotate"}]){
    for(const version of [undefined,null,[initialVersion],initialVersion.slice(0,-4)+"Z","bad"]){
      assert.equal((await patchPoint({...initialEdit,version,...change})).status,400);
    }
    for(const siteActive of [undefined,null,1,"true",[true]]){
      assert.equal((await patchPoint({...initialEdit,siteActive,...change})).status,400);
    }
    assert.equal((await patchPoint({...initialEdit,...change},adminB)).status,404);
  }
  assert.equal((await patchPoint({...initialEdit,active:false,action:"rotate"})).status,400);
  const sameMillisecond=initialVersion.slice(0,-2)+(initialVersion.endsWith("0Z")?"1Z":"0Z");
  assert.equal((await patchPoint({...initialEdit,version:sameMillisecond,active:false})).status,409);
  {
    // A separate directory with a timestamp tie across both page boundaries.
    const tenant="tenant-directory";
    const supervisor=await session("directory-admin",tenant,"globesecure_supervisor");
    const directory=(query="")=>invoke("/api/supervision/patrol"+query,supervisor);
    const addSite=async(name,active=true)=>(await pool.query(
      "INSERT INTO gs_sites(tenant_id,name,active,created_by_sub) VALUES($1,$2,$3,'directory-admin') RETURNING id",
      [tenant,name,active])).rows[0].id;
    const east=await addSite("East"),west=await addSite("West"),closed=await addSite("Closed",false);
    const {rows:points}=await pool.query(`
      INSERT INTO gs_patrol_checkpoints(tenant_id,site_id,label,code_digest,active,created_by_sub,created_at,updated_at)
      SELECT $1,CASE n WHEN 205 THEN $4::uuid WHEN 204 THEN $3::uuid ELSE $2::uuid END,
        'Point '||n,lpad(n::text,64,'d'),n<>203,'directory-admin',
        date_trunc('second',now())+interval '500 microseconds'
          -CASE WHEN n=1 THEN interval '1 hour' ELSE interval '10 minutes' END,
        date_trunc('second',now())-interval '1 second'+interval '123456 microseconds'
      FROM generate_series(1,205) AS series(n) RETURNING id,site_id,label,active,created_at`,
      [tenant,east,west,closed]);
    points.sort((a,b)=>b.created_at-a.created_at||b.id.localeCompare(a.id));
    const activeEast=points.filter(p=>p.site_id===east&&p.active);
    const {rows:[shift]}=await pool.query(`
      INSERT INTO gs_shifts(tenant_id,agent_sub,consent_version,consented_at,started_at)
      VALUES($1,'directory-agent','fixture',now()-interval '5 minutes',now()-interval '5 minutes') RETURNING id`,[tenant]);
    const {rows:visits}=await pool.query(`
      INSERT INTO gs_patrol_visits(tenant_id,shift_id,agent_sub,checkpoint_id,visited_at)
      SELECT $1,$2,'directory-agent',id,now()-n*interval '1 second'
      FROM unnest($3::uuid[]) WITH ORDINALITY AS entries(id,n) RETURNING id,checkpoint_id,visited_at`,
      [tenant,shift.id,activeEast.slice(0,101).map(p=>p.id)]);
    const latest=visits.sort((a,b)=>b.visited_at-a.visited_at).slice(0,100).map(v=>v.id);
    const scope="?siteId="+east;
    for(const [query,expected] of [["",points],[scope,activeEast],["?view=points",points]]){
      const first=await directory(query);
      assert.equal(first.status,200);
      assert.equal(first.payload.checkpoints.length,200);
      assert.equal(first.payload.next_after,expected[199].id);
      const last=await directory(query+(query?"&":"?")+"after="+first.payload.next_after);
      assert.equal(last.status,200);
      assert.equal(last.payload.next_after,null);
      const listed=[...first.payload.checkpoints,...last.payload.checkpoints];
      const selection={siteId:east,siteName:"East",seenIds:[]};
      assert.equal(validPatrolPointPage(first.payload,selection),query===scope);
      assert.equal(validCheckpointPage(first.payload,[]),Boolean(query));
      if(query===scope){
        const continuation={...selection,seenIds:first.payload.checkpoints.map(p=>p.id),
          before:first.payload.checkpoints.at(-1).created_at};
        assert.equal(validPatrolPointPage(last.payload,continuation),true);
        assert.equal(validPatrolPointPage(first.payload,continuation),false);
        assert.equal(validPatrolPointPage(last.payload,{...continuation,siteName:"West"}),false);
      }
      assert.deepEqual(listed.map(p=>p.id),expected.map(p=>p.id),"no duplicate, skipped or out-of-scope checkpoints");
      for(const page of [first.payload,last.payload]){
        assert.deepEqual(Object.keys(page).sort(),["checkpoints","next_after","visits"]);
        assert.deepEqual(page.visits.map(v=>v.id),query?[]:latest);
        for(const p of page.checkpoints){
          assert.deepEqual(Object.keys(p).sort(),["active","created_at","id","label","site_active","site_id","site_name","version"]);
          assert.equal(p.site_active,p.site_id!==closed);
          assert.match(p.version,versionPattern);
          assert.match(p.version,/\.123456Z$/,"all directory views must preserve database microseconds");
        }
        for(const v of page.visits)assert.deepEqual(Object.keys(v).sort(),["agent_sub","id","label","site_id","site_name","visited_at"]);
      }
    }
    const cursor=activeEast[1].id;
    const exact=await directory(scope+"&after="+cursor);
    assert.equal(exact.status,200);
    assert.equal(exact.payload.checkpoints.length,200);
    assert.equal(exact.payload.next_after,null,"exactly 200 remaining needs no extra page");
    for(const site of [closed,siteA.id,cursor]){
      const empty=await directory("?siteId="+site);
      assert.equal(empty.status,200);
      assert.deepEqual(empty.payload,{checkpoints:[],visits:[],next_after:null});
    }
    for(const after of [pointId,east])assert.equal((await directory("?after="+after)).status,404);
    for(const after of [pointId,points.find(p=>!p.active).id,points.find(p=>p.site_id===west).id])
      assert.equal((await directory(scope+"&after="+after)).status,404);
    assert.equal((await directory("?siteId="+closed+"&after="+points.find(p=>p.site_id===closed).id)).status,404);
    for(const query of ["?after=bad","?siteId=bad","?other=1",scope+"&siteId="+east,"?after="+cursor+"&after="+cursor])
      assert.equal((await directory(query)).status,400,query);

    // Older visits span a page boundary at the same microsecond. Historical
    // scans remain visible when their point or site is no longer active.
    const {rows:older}=await pool.query(`
      INSERT INTO gs_patrol_visits(tenant_id,shift_id,agent_sub,checkpoint_id,visited_at)
      SELECT $1,$2,'directory-agent',c.id,date_trunc('second',now())-interval '200 seconds'+interval '500 microseconds'
      FROM gs_patrol_checkpoints c WHERE c.tenant_id=$1 AND NOT EXISTS (
        SELECT 1 FROM gs_patrol_visits v WHERE v.tenant_id=$1 AND v.shift_id=$2 AND v.checkpoint_id=c.id
      ) RETURNING id,checkpoint_id,visited_at`,[tenant,shift.id]);
    const pointById=new Map(points.map(p=>[p.id,p]));
    const names=new Map([[east,"East"],[west,"West"],[closed,"Closed"]]);
    const history=[...visits,...older].sort((a,b)=>b.visited_at-a.visited_at||b.id.localeCompare(a.id))
      .map(({id,checkpoint_id,visited_at})=>{
        const {site_id,label}=pointById.get(checkpoint_id);
        return {id,agent_sub:"directory-agent",visited_at:visited_at.toISOString(),label,site_id,site_name:names.get(site_id)};
      });
    const view="?view=visits";
    for(const [site,count] of [[null,205],[east,203],[closed,1]]){
      const expected=history.filter(v=>!site||v.site_id===site);
      assert.equal(expected.length,count);
      const query=view+(site?"&siteId="+site:"");
      for(let offset=0;offset<count;offset+=100){
        const page=await directory(query+(offset?"&after="+expected[offset-1].id:""));
        const next_after=count>offset+100?expected[offset+99].id:null;
        assert.deepEqual(page,{status:200,payload:{visits:expected.slice(offset,offset+100),next_after}});
        const scope={siteId:site??"",seenIds:expected.slice(0,offset).map(v=>v.id),
          before:offset?expected[offset-1].visited_at:undefined};
        assert.equal(validPatrolVisitPage(page.payload,scope),true);
        assert.equal(validPatrolVisitPage(page.payload,{...scope,siteId:siteA.id}),false);
      }
    }
    const visitId=history[0].id;
    assert.deepEqual(await directory(view+"&after="+history.at(-101).id),
      {status:200,payload:{visits:history.slice(-100),next_after:null}});
    const emptyHistory={status:200,payload:{visits:[],next_after:null}};
    assert.deepEqual(await directory(view+"&after="+history.at(-1).id),emptyHistory);
    assert.deepEqual(await invoke("/api/supervision/patrol"+view,adminA),emptyHistory);
    assert.equal((await invoke("/api/supervision/patrol"+view,agentA)).status,403);
    assert.equal((await invoke("/api/supervision/patrol"+view+"&after="+visitId,adminA)).status,404);
    assert.equal((await directory(view+"&siteId="+west+"&after="+visitId)).status,404);
    assert.equal((await directory(view+"&after="+cursor)).status,404,"checkpoint id is not a visit cursor");
    for(const query of ["?view=unknown",view+"&view=visits",view+"&after=bad",view+"&siteId=bad",
      view+"&after="+visitId+"&after="+visitId,view+"&siteId="+west+"&siteId="+east,
      "?day=2026-03-08","?view=points&day=2026-03-08",view+"&day=2026-02-29",
      view+"&day=2026-03-08&%64ay=2026-03-08"])
      assert.equal((await directory(query)).status,400,query);

    // Reposition the 205 disposable visits after checking the unfiltered
    // history. The first two East rows straddle the selected day, so 201
    // East visits remain, even on a day with a missing or repeated hour.
    for(const [day,start,end] of [
      ["2026-03-08","2026-03-08T05:00:00Z","2026-03-09T04:00:00Z"],
      ["2026-11-01","2026-11-01T04:00:00Z","2026-11-02T05:00:00Z"],
    ]){
      const eastIds=history.filter(row=>row.site_id===east).map(row=>row.id);
      const ids=[...eastIds,...history.filter(row=>row.site_id!==east).map(row=>row.id)];
      await pool.query(`UPDATE gs_patrol_visits v SET visited_at=CASE i.n
          WHEN 1 THEN $3::timestamptz-interval '1 microsecond'
          WHEN 2 THEN $4::timestamptz
          WHEN 3 THEN $3::timestamptz
          WHEN 4 THEN $4::timestamptz-interval '1 microsecond'
          WHEN 5 THEN $3::timestamptz+interval '90 minutes'
          WHEN 6 THEN $3::timestamptz+interval '150 minutes'
          ELSE $3::timestamptz+interval '4 hours' END
        FROM unnest($2::uuid[]) WITH ORDINALITY AS i(id,n)
        WHERE v.tenant_id=$1 AND v.id=i.id`,[tenant,ids,start,end]);
      const dayQuery=view+"&day="+day;
      const eastQuery=dayQuery+"&siteId="+east;
      for(const outside of ids.slice(0,2)){
        assert.equal((await directory(eastQuery+"&after="+outside)).status,404);
      }
      assert.equal((await directory(eastQuery+"&after="+ids.at(-1))).status,404);
      assert.equal((await invoke("/api/supervision/patrol"+eastQuery+"&after="+ids[3],adminA)).status,404);
      const collected=[];
      let before;
      for(const count of [100,100,1]){
        const after=collected.at(-1);
        const response=await directory(eastQuery+(after?"&after="+after:""));
        assert.equal(response.status,200);
        assert.ok(validPatrolVisitPage(response.payload,{siteId:east,day,seenIds:collected,before}));
        const {visits:items,next_after}=response.payload;
        assert.equal(items.length,count);
        collected.push(...items.map(item=>item.id));
        before=items.at(-1).visited_at;
        assert.equal(next_after,count===100?collected.at(-1):null);
      }
      assert.equal(collected[0],ids[3]);
      assert.equal(collected.at(-1),ids[2]);
      assert.deepEqual(new Set(collected),new Set(eastIds.slice(2)));
      assert.deepEqual(await directory(eastQuery+"&after="+ids[2]),emptyHistory);
      const inactive=await directory(dayQuery+"&siteId="+closed);
      assert.equal(inactive.status,200);
      assert.equal(inactive.payload.visits.length,1);
      assert.equal(inactive.payload.visits[0].site_id,closed);
    }

    // The scheduler sees only eligible shifts. The 200th and 201st have
    // identical starts, and the preceding ineligible rows must not count.
    const noPoint=await addSite("Empty");
    const slotView="?view=assignments";
    assert.deepEqual(await directory(slotView),{status:200,payload:{assignments:[],after:null,next_after:null}});
    await pool.query(`INSERT INTO gs_agent_roster(tenant_id,agent_sub)
      SELECT $1,'slot-agent-'||n FROM generate_series(1,208) AS series(n)`,[tenant]);
    const {rows:slots}=await pool.query(`WITH seed AS (
      INSERT INTO gs_assignments(tenant_id,agent_sub,title,site_id,site_label,starts_at,ends_at,created_by_sub,status)
      SELECT $1,'slot-agent-'||n,'Test de quart',
        CASE n WHEN 204 THEN $3::uuid WHEN 205 THEN $4::uuid WHEN 206 THEN NULL ELSE $2::uuid END,
        'Site de test',date_trunc('milliseconds',now())+interval '345 microseconds'
          +CASE WHEN n<=203 THEN interval '1 hour' ELSE interval '-2 hours' END,
        now()+CASE WHEN n=207 THEN interval '-1 hour' ELSE interval '2 hours' END,'directory-admin',
        CASE WHEN n=208 THEN 'cancelled' ELSE 'scheduled' END
      FROM generate_series(1,208) AS series(n)
      RETURNING id,agent_sub,site_id,status,ends_at
    ) SELECT id FROM seed WHERE site_id=$2 AND status='scheduled' AND ends_at>now() ORDER BY id`,
      [tenant,east,closed,noPoint]);
    assert.equal(slots.length,203);
    const head=await directory(slotView);
    assert.ok(validPatrolAssignments(head.payload,[]));
    assert.equal(head.payload.next_after,slots[199].id);
    const nextSlots=slotView+"&after="+head.payload.next_after;
    const tail=await directory(nextSlots);
    assert.ok(validPatrolAssignments(tail.payload,[slots[199].id]));
    assert.equal(tail.payload.next_after,null);
    const offered=[...head.payload.assignments,...tail.payload.assignments];
    assert.deepEqual(offered.map(slot=>slot.id),slots.map(slot=>slot.id));
    assert.ok(offered.every(slot=>slot.site_id===east&&slot.site_name==="East"));
    assert.equal((await invoke("/api/supervision/patrol"+slotView,agentA)).status,403);
    assert.equal((await invoke("/api/supervision/patrol"+nextSlots,adminA)).status,404);
    assert.equal((await directory(slotView+"&siteId="+east)).status,400);
    assert.equal((await directory(slotView+"&after="+cursor)).status,404);
    assert.equal((await directory(slotView+"&after="+slots.at(-1).id)).status,404);
    await pool.query("UPDATE gs_assignments SET starts_at=now()-interval '2 hours', ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND id=$2",
      [tenant,slots[199].id]);
    assert.equal((await directory(nextSlots)).status,404,"expired cursor must not fall back to page one");

    // Same site, same instant, then even the same agent again. Neither an
    // old revision nor a form that predates revisions can create the patrol.
    const selected=offered[0];
    assert.equal(selected.revision,"0");
    const schedulePath="/api/supervision/patrol/schedule";
    const planInput={assignmentId:selected.id,checkpointId:activeEast[0].id,
      dueAt:new Date(Date.parse(selected.starts_at)+60000).toISOString(),graceMinutes:15};
    await pool.query("INSERT INTO gs_agent_roster(tenant_id,agent_sub) VALUES($1,'relief-agent')",[tenant]);
    const changeAgent=async(agentSub,expectedRevision)=>{
      const edit=await invoke("/api/supervision/assignments/reschedule",supervisor,"POST",{
        assignmentId:selected.id,agentSub,siteId:selected.site_id,title:selected.title,
        startsAt:selected.starts_at,endsAt:selected.ends_at,expectedRevision
      });
      assert.equal(edit.status,200);
    };
    const createPlan=extra=>invoke(schedulePath,supervisor,"POST",{...planInput,...extra});
    const stale=async extra=>{
      const result=await createPlan(extra);
      assert.equal(result.status,409);
      assert.equal(result.payload.code,"STALE_ASSIGNMENT");
      assert.deepEqual(Object.keys(result.payload).sort(),["code","error"]);
    };
    const counts=async()=> (await pool.query(`SELECT
      (SELECT count(*)::int FROM gs_patrol_schedule WHERE tenant_id=$1) AS plans,
      (SELECT count(*)::int FROM gs_patrol_schedule_events WHERE tenant_id=$1) AS events,
      (SELECT count(*)::int FROM gs_audit WHERE tenant_id=$1 AND action='patrol.schedule.create') AS audits`,
      [tenant])).rows[0];
    await changeAgent("relief-agent","0");
    await stale({expectedRevision:selected.revision});
    await changeAgent(selected.agent_sub,"1");
    await stale({expectedRevision:selected.revision});
    await stale({expectedRevision:"1"});
    await stale({});
    assert.equal((await createPlan({expectedRevision:2})).status,400);
    assert.equal((await invoke(schedulePath,adminB,"POST",{...planInput,expectedRevision:"2"})).status,404);
    assert.deepEqual(await counts(),{plans:0,events:0,audits:0});
    const revised=(await directory(slotView)).payload.assignments.find(row=>row.id===selected.id);
    assert.deepEqual(revised,{...selected,revision:"2"});
    // Hold the assignment revision constant while the point itself changes.
    // A timestamp rounded to milliseconds must not be able to authorize it.
    const readSelectedPoint=async()=>(await directory(scope)).payload.checkpoints
      .find(point=>point.id===planInput.checkpointId);
    const shown=await readSelectedPoint();
    const currentRevision={expectedRevision:revised.revision};
    const stalePoint=async extra=>{
      const result=await createPlan({...currentRevision,...extra});
      assert.equal(result.status,409);
      assert.equal(result.payload.code,"STALE_CHECKPOINT");
      assert.deepEqual(Object.keys(result.payload).sort(),["code","error"]);
      assert.deepEqual(await counts(),{plans:0,events:0,audits:0});
    };
    assert.equal((await createPlan({...currentRevision,expectedCheckpointVersion:null})).status,400);
    assert.equal((await invoke(schedulePath,adminB,"POST",{
      ...planInput,...currentRevision,expectedCheckpointVersion:shown.version
    })).status,404);
    await pool.query(`UPDATE gs_patrol_checkpoints SET updated_at=updated_at+interval '1 microsecond'
      WHERE tenant_id=$1 AND id=$2`,[tenant,shown.id]);
    const advanced=await readSelectedPoint();
    assert.equal(advanced.version,shown.version.replace(".123456Z",".123457Z"));
    await stalePoint({expectedCheckpointVersion:shown.version});
    const rotation=await patchPoint({...editSnapshot(advanced),action:"rotate"},supervisor);
    assert.equal(rotation.status,200);
    await stalePoint({expectedCheckpointVersion:advanced.version});
    const disabled=await togglePoint(rotation.payload.checkpoint,false,supervisor);
    assert.equal((await createPlan({...currentRevision,expectedCheckpointVersion:disabled.version})).status,404);
    const reenabled=await togglePoint(disabled,true,supervisor);
    await stalePoint({expectedCheckpointVersion:rotation.payload.checkpoint.version});
    await stalePoint({});
    const reselected=await readSelectedPoint();
    assert.equal(reselected.version,reenabled.version);
    const versions={...currentRevision,expectedCheckpointVersion:reselected.version};
    // An unchanged assignment starts 345 microseconds after its displayed
    // millisecond. Its true lower bound must govern the insert.
    const preciseSlot=offered[1];
    assert.equal((await createPlan({
      ...versions,assignmentId:preciseSlot.id,expectedRevision:preciseSlot.revision,dueAt:preciseSlot.starts_at
    })).status,400,"rounding the assignment start down must not admit an early patrol");
    assert.equal((await createPlan({...versions,dueAt:revised.ends_at})).status,400,"the shift end is exclusive");
    assert.deepEqual(await counts(),{plans:0,events:0,audits:0});
    const blocker=await pool.connect();
    let pending,fence;
    try{
      await blocker.query("BEGIN");
      const locked=await blocker.query("SELECT id FROM gs_assignments WHERE tenant_id=$1 AND id=$2 FOR UPDATE",
        [tenant,selected.id]);
      assert.equal(locked.rowCount,1);
      pending=createPlan(versions).catch(error=>({error}));
      // Observe the request waiting on this assignment before recording the earliest valid creation time.
      const deadline=performance.now()+5000;
      for(;;){
        const {rows:[{waiting}]}=await blocker.query(`
          SELECT EXISTS(SELECT 1 FROM pg_locks w WHERE NOT w.granted AND w.locktype='transactionid'
            AND pg_backend_pid()=ANY(pg_blocking_pids(w.pid))) AS waiting`);
        if(waiting)break;
        assert.ok(performance.now()<deadline,"patrol creation did not wait for the assignment");
        await sleep(10);
      }
      fence=(await blocker.query("SELECT clock_timestamp()::text AS instant")).rows[0].instant;
      await blocker.query("COMMIT");
    }catch(error){
      await blocker.query("ROLLBACK").catch(()=>{});
      await pending;
      throw error;
    }finally{blocker.release();}
    const accepted=await pending;
    if(accepted.error)throw accepted.error;
    assert.equal(accepted.status,201);
    assert.deepEqual(Object.keys(accepted.payload.plan).sort(),
      ["assignment_id","checkpoint_id","due_at","grace_minutes","id","status"]);
    assert.equal(accepted.payload.plan.assignment_id,selected.id);
    assert.equal(accepted.payload.plan.checkpoint_id,reselected.id);
    assert.ok(!JSON.stringify(accepted.payload).includes(reselected.version));
    assert.deepEqual(await counts(),{plans:1,events:1,audits:1});
    // Compare in PostgreSQL so converting through a JS Date cannot hide microsecond differences.
    const instants=await pool.query(`
      SELECT p.created_at>=$3::timestamptz AS after_wait,p.created_at=e.created_at AS recorded,p.created_at=a.at AS audited
      FROM gs_patrol_schedule p
      JOIN gs_patrol_schedule_events e ON e.tenant_id=p.tenant_id AND e.schedule_id=p.id
        AND e.actor_sub=p.created_by_sub AND e.action='create'
      JOIN gs_audit a ON a.tenant_id=p.tenant_id AND a.actor_sub=p.created_by_sub AND a.action='patrol.schedule.create'
      WHERE p.tenant_id=$1 AND p.id=$2 AND p.created_by_sub='directory-admin'`,[tenant,accepted.payload.plan.id,fence]);
    assert.deepEqual(instants.rows,[{after_wait:true,recorded:true,audited:true}]);

    // Site activation can change independently of the checkpoint's own version.
    const marker=await invoke("/api/supervision/patrol",supervisor,"POST",{siteId:west,label:"West entrance"});
    assert.equal(marker.status,201);
    const original=marker.payload.checkpoint;
    assert.equal(original.site_name,"West");
    assert.equal(original.site_active,true);
    const deactivate=await invoke("/api/supervision/sites",supervisor,"PATCH",{id:west,action:"setActive",active:false});
    assert.equal(deactivate.status,200);
    for(const change of [{active:false},{action:"rotate"}]){
      const conflict=await patchPoint({...editSnapshot(original),...change},supervisor);
      assert.equal(conflict.status,409);
      assert.deepEqual(Object.keys(conflict.payload),["error"]);
      assert.ok(!conflict.payload.error.includes(marker.payload.code));
    }
    const readMarker=async()=>(await directory("?view=points")).payload.checkpoints.find(p=>p.id===original.id);
    const refreshed=await readMarker();
    assert.equal(refreshed.version,original.version);
    assert.equal(refreshed.active,true);
    assert.equal(refreshed.site_active,false);
    const emergency=await patchPoint({...editSnapshot(refreshed),action:"rotate"},supervisor);
    assert.equal(emergency.status,200);
    assert.equal(checkpointReceipt({method:"PATCH",previous:refreshed,body:{...editSnapshot(refreshed),action:"rotate"}},
      emergency.status,emergency.payload)?.receipt.site_active,false);
    assert.match(emergency.payload.code,/^[A-Za-z0-9_-]{32}$/);
    assert.notEqual(emergency.payload.code,marker.payload.code);
    assert.notEqual(emergency.payload.checkpoint.version,original.version);
    assert.equal(emergency.payload.checkpoint.site_name,"West");
    assert.equal(emergency.payload.checkpoint.site_active,false);
    const paused=await togglePoint(emergency.payload.checkpoint,false,supervisor);
    const restored=await togglePoint(paused,true,supervisor);
    const current=await readMarker();
    assert.equal(current.version,restored.version);
    assert.equal(current.active,true);
    assert.equal(current.site_active,false,"checkpoint maintenance must not reactivate the site");
    const sites=await invoke("/api/supervision/sites",supervisor);
    assert.equal(validPointSites(sites.payload),true);
    assert.equal(sites.payload.sites.find(s=>s.id===west).active,false);
    assert.deepEqual((await directory("?siteId="+west)).payload.checkpoints,[]);
    assert.ok(!JSON.stringify(current).includes(emergency.payload.code));
  }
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
  const suspendedPoint=await togglePoint(missingPoint.payload.checkpoint,false);
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA)).payload.plans.find(p=>p.id===missingPlan.payload.plan.id)?.display_status,"suspended","inactive checkpoint must not trigger false overdue alert");
  await togglePoint(suspendedPoint,true);
  assert.equal((await invoke("/api/supervision/patrol/schedule",adminA)).payload.plans.find(p=>p.id===missingPlan.payload.plan.id)?.display_status,"overdue");


  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,409,"one visit per checkpoint per shift");
  assert.equal((await invoke("/api/agent/patrol",agentB)).payload.visits.length,0,"other tenant's agent cannot see visit");
  assert.equal((await invoke("/api/supervision/patrol",adminB)).payload.visits.length,0,"other tenant supervisor cannot see visits");
  const priorVisits=(await invoke("/api/supervision/patrol",adminA)).payload.visits;
  assert.equal(priorVisits.length,1);
  const disabledPoint=await togglePoint(sitesWithPoints.payload.checkpoints[0],false);
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,404,"disabled code rejected");
  const enabledPoint=await togglePoint(disabledPoint,true);
  const staleToggle=await patchPoint({...initialEdit,active:false});
  assert.equal(staleToggle.status,409,"the original version stays stale after reactivation");
  assert.deepEqual(Object.keys(staleToggle.payload),["error"]);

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
  const submitted=await invoke("/api/client/requests",clientA,"POST",requestBody);
  assert.equal(submitted.status,201,JSON.stringify(submitted.payload));
  const requestId=submitted.payload.request.id;
  assert.equal((await invoke("/api/client/requests",clientA)).payload.requests.length,1);
  assert.equal((await invoke("/api/client/requests",clientB)).payload.requests.length,0,"tenant B cannot see A request");
  assert.equal((await invoke("/api/client/requests",clientC)).payload.requests.length,0,"other client in same tenant cannot see A request");
  assert.equal((await invoke("/api/supervision/requests",adminB)).payload.requests.length,0,"tenant B supervisor must not see A requests");
  assert.equal((await invoke("/api/supervision/requests",adminA)).payload.requests.length,1);
  assert.equal((await invoke("/api/supervision/requests",clientA)).status,403);
  assert.equal((await invoke("/api/supervision/requests",adminB,"PATCH",{id:requestId,action:"acknowledge"})).status,409,"cross-tenant update must fail");
  assert.equal((await invoke("/api/supervision/requests",adminA,"PATCH",{id:requestId,action:"close"})).status,409,"cannot close a request before acknowledgement");
  assert.equal((await invoke("/api/supervision/requests",adminA,"PATCH",{id:requestId,action:"acknowledge"})).status,200);
  assert.equal((await invoke("/api/supervision/requests",adminA,"PATCH",{id:requestId,action:"acknowledge"})).status,409,"no duplicate transitions");
  assert.equal((await invoke("/api/client/requests",clientA)).payload.requests[0].status,"acknowledged");
  assert.equal((await invoke("/api/supervision/requests",adminA,"PATCH",{id:requestId,action:"close"})).status,200);
  assert.equal((await invoke("/api/client/requests",clientA)).payload.requests[0].status,"closed");
  const requestEvents=await pool.query("SELECT action,tenant_id FROM gs_client_request_events WHERE request_id=$1 ORDER BY id",[requestId]);
  assert.deepEqual(requestEvents.rows.map(e=>e.action),["acknowledge","close"],"request lifecycle must be append-only");
  assert.ok(requestEvents.rows.every(e=>e.tenant_id==="tenant-a"));
  // Persistent quota: first request plus nine additional submissions is allowed,
  // but an eleventh request by the same TAKATAK identity is refused.
  for(let n=0;n<9;n++){
    const extra=await invoke("/api/client/requests",clientA,"POST",{...requestBody,title:"Demande supplémentaire "+n});
    assert.equal(extra.status,201,JSON.stringify(extra.payload));
  }
  assert.equal((await invoke("/api/client/requests",clientA,"POST",requestBody)).status,429,"durable 24h quota must reject request 11");
  // A second agent in the SAME tenant also needs an actual assignment at the checkpoint site.
  const gammaClock=await invoke("/api/agent/shifts",agentC,"POST",{action:"start",consent:true,consentVersion:"2026-10-14",position:loc});
  assert.equal(gammaClock.status,200,JSON.stringify(gammaClock.payload));
  assert.equal((await invoke("/api/agent/patrol",agentC,"POST",{code})).status,403,"same-tenant but unassigned agent must not scan");
  assert.equal((await invoke("/api/agent/shifts",agentC,"POST",{action:"stop"})).status,200);
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,409,"stopped shift cannot scan");
  const stored=await pool.query("SELECT code_digest FROM gs_patrol_checkpoints WHERE tenant_id=$1 AND id=$2",["tenant-a",pointId]);
  assert.equal(stored.rowCount,1);
  assert.notEqual(stored.rows[0].code_digest,code,"plaintext checkpoint secret must not be stored");
  const rotation={...editSnapshot(enabledPoint),action:"rotate"};
  assert.equal((await patchPoint(rotation,adminB)).status,404,"another tenant cannot rotate the marker");
  const race=await Promise.all([patchPoint(rotation),patchPoint(rotation)]);
  const [rotated,stale]=race.sort((a,b)=>a.status-b.status);
  assert.equal(rotated.status,200);
  assert.equal(stale.status,409);
  assert.match(rotated.payload.checkpoint.version,versionPattern);
  assert.equal(rotated.payload.checkpoint.site_active,true);
  assert.equal(rotated.payload.checkpoint.site_name,siteA.name);
  assert.notEqual(rotated.payload.checkpoint.version,rotation.version);
  assert.doesNotMatch(JSON.stringify(rotated.payload),/"code_digest":/);
  const updatedCode=rotated.payload.code;
  assert.match(updatedCode,/^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(updatedCode,code,"rotation must invalidate original marker");
  assert.deepEqual(Object.keys(stale.payload),["error"]);
  assert.ok(!JSON.stringify(stale.payload).includes(updatedCode));
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code})).status,404,"old code must be invalid after rotation");
  assert.equal((await invoke("/api/agent/patrol",agentA,"POST",{code:updatedCode})).status,409,"new code is recognized but stopped shift cannot visit");
  const postRotation=await invoke("/api/supervision/patrol",adminA);
  assert.deepEqual(postRotation.payload.visits,priorVisits,"old visits must survive marker rotation");
  assert.equal(postRotation.payload.checkpoints.find(p=>p.id===pointId).version,rotated.payload.checkpoint.version);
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
