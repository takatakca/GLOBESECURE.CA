// Isolated CI integration test. NEVER point this at a production database.
import { spawn,spawnSync } from "node:child_process";
import { SignJWT } from "jose";
import pg from "pg";
import assert from "node:assert/strict";
import { validAgentAgenda } from "../lib/agent-agenda.mjs";
import { validHistoryPage } from "../lib/assignment-history.mjs";
import { matchesAssignmentReceipt } from "../lib/assignment-receipt.mjs";
import { updateFutureAssignment } from "../lib/reschedule-store.mjs";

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
  const response=await fetch(base+path,{
    method,
    headers:{"Cookie":roleCookie,"Origin":"https://globesecure.ca",...(body ? {"Content-Type":"application/json"}:{}),...extraHeaders},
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
  {
    const tenant="tenant-supervisor-pages",foreign="tenant-other-pages";
    const supervisor=await session("pages-supervisor",tenant,"globesecure_supervisor");
    const path="/api/supervision/assignments";
    const page=query=>invoke(path+query,supervisor);
    const {rows:members}=await pool.query(`
      INSERT INTO gs_agent_roster(tenant_id,agent_sub,registered_at)
      SELECT CASE WHEN n=205 THEN $2 ELSE $1 END,'staff-'||lpad((CASE WHEN n=205 THEN 1 ELSE n END)::text,3,'0'),
        now()-CASE WHEN n=1 THEN interval '30 days' ELSE interval '20 days' END
      FROM generate_series(205,1,-1) AS series(n) RETURNING tenant_id,agent_sub,registered_at`,[tenant,foreign]);
    // One shift spans the cutoff. The rest tie across the page boundary, except one expired shift.
    const {rows:slots}=await pool.query(`
      WITH starts AS (
        SELECT tenant_id,agent_sub,CASE agent_sub
          WHEN 'staff-001' THEN now()-interval '14 days 1 hour'
          WHEN 'staff-204' THEN now()-interval '15 days'
          ELSE date_trunc('second',now())+interval '1 day 500 microseconds' END AS begins
        FROM gs_agent_roster WHERE tenant_id IN ($1,$2)
      )
      INSERT INTO gs_assignments(tenant_id,agent_sub,title,site_label,starts_at,ends_at,created_by_sub)
      SELECT tenant_id,agent_sub,'Duty '||agent_sub,'Sample site',begins,begins+interval '2 hours','pages-supervisor' FROM starts
      RETURNING tenant_id,id,agent_sub,title,site_label,site_id,starts_at,ends_at,status,created_at`,[tenant,foreign]);
    const staff=members.filter(r=>r.tenant_id===tenant)
      .sort((a,b)=>b.registered_at-a.registered_at||a.agent_sub.localeCompare(b.agent_sub))
      .map(r=>({agent_sub:r.agent_sub,registered_at:r.registered_at.toISOString()}));
    const hidden=slots.filter(r=>r.tenant_id===foreign||r.agent_sub==="staff-204");
    const duties=slots.filter(r=>!hidden.includes(r)).sort((a,b)=>a.starts_at-b.starts_at||a.id.localeCompare(b.id))
      .map(({tenant_id,...r})=>({...r,revision:"0",starts_at:r.starts_at.toISOString(),ends_at:r.ends_at.toISOString(),created_at:r.created_at.toISOString()}));
    assert.equal(staff.length,204);
    assert.equal(duties.length,203);
    const after="?after="+duties[199].id;
    for(const [query,offset,number] of [
      ["",0,1],["?rosterPage=2",0,2],[after,200,1],[after+"&rosterPage=2",200,2],["?after="+duties[2].id,3,1]
    ]){
      const result=await page(query);
      assert.equal(result.status,200,query);
      assert.deepEqual(result.payload,{
        assignments:duties.slice(offset,offset+200),next_after:offset===0?duties[199].id:null,
        roster:staff.slice((number-1)*200,number*200),roster_page:number,roster_has_more:number===1
      },query);
    }
    const agent=await session("staff-001",tenant,"globesecure_agent");
    const compare="?review="+duties.at(-1).id;
    const {created_at:omitted,...currentDuty}=duties.at(-1);
    assert.deepEqual(await page(compare),{status:200,payload:{assignment:currentDuty}},
      "read the 203rd assignment without paging through the roster");
    assert.equal((await invoke(path+compare,agent)).status,403);
    for(const row of hidden)assert.equal((await page("?review="+row.id)).status,404);
    for(const invalid of ["?review=bad",compare+"&rosterPage=1",compare+"&after="+duties[0].id,
      compare+"&%72eview="+currentDuty.id,compare+"&tenant_id=other"])assert.equal((await page(invalid)).status,400);
    assert.equal((await invoke(path+after+"&rosterPage=2",agent)).status,403);
    for(const row of hidden)assert.equal((await page("?after="+row.id)).status,404);
    for(const query of ["?after=","?after=bad",after+"&after="+duties[0].id,"?limit=10","?rosterPage=","?rosterPage=0","?rosterPage=02",
      "?rosterPage=bad","?rosterPage=1&rosterPage=2"])assert.equal((await page(query)).status,400,query);

    // Place only this fixture's visible shifts around two local midnights.
    const {rows:[{day}]}=await pool.query("SELECT to_char((now() AT TIME ZONE 'America/Toronto')::date+3,'YYYY-MM-DD') AS day");
    await pool.query(`
      WITH limits AS (
        SELECT ($3::date::timestamp AT TIME ZONE 'America/Toronto') AS lo,
               (($3::date+1)::timestamp AT TIME ZONE 'America/Toronto') AS hi
      ), times AS (
        SELECT src.id,
          CASE src.n WHEN 1 THEN lo-interval '1 hour' WHEN 2 THEN hi WHEN 3 THEN lo-interval '1 hour'
                     WHEN 4 THEN hi-interval '1 hour' ELSE lo+interval '6 hours' END AS begin_at,
          CASE src.n WHEN 1 THEN lo WHEN 2 THEN hi+interval '1 hour' WHEN 3 THEN lo+interval '1 millisecond'
                     WHEN 4 THEN hi+interval '1 hour' ELSE lo+interval '7 hours' END AS finish_at
        FROM unnest($2::uuid[]) WITH ORDINALITY AS src(id,n) CROSS JOIN limits
      )
      UPDATE gs_assignments a SET starts_at=t.begin_at,ends_at=t.finish_at
      FROM times t WHERE a.tenant_id=$1 AND a.id=t.id`,[tenant,duties.map(row=>row.id),day]);
    const filter="?day="+day+"&rosterPage=2";
    const first=await page(filter);
    assert.equal(first.status,200);
    assert.equal(first.payload.day,day);
    assert.deepEqual(first.payload.roster,staff.slice(200));
    assert.equal(first.payload.assignments.length,200);
    assert.equal(first.payload.next_after,first.payload.assignments.at(-1).id);
    const last=await page(filter+"&after="+first.payload.next_after);
    assert.equal(last.status,200);
    assert.equal(last.payload.day,day);
    assert.equal(last.payload.next_after,null);
    assert.deepEqual(last.payload.roster,staff.slice(200));
    const ids=[...first.payload.assignments,...last.payload.assignments].map(row=>row.id);
    assert.deepEqual(ids,[duties[2].id,...duties.slice(4).map(row=>row.id).sort(),duties[3].id]);
    for(const row of [...hidden,duties[0],duties[1]])assert.equal((await page(filter+"&after="+row.id)).status,404);
    assert.equal((await invoke(path+filter,agent)).status,403);
    assert.equal((await page("?review="+duties[0].id)).status,200);
    for(const query of [filter+"&day="+day,filter+"&review="+duties[0].id,"?day=2027-02-29","?day="]){
      assert.equal((await page(query)).status,400,query);
    }
  }
  // Sites are owned by their tenant; supervisors do not gain another tenant's sites.
  assert.equal((await invoke("/api/supervision/sites",agentA)).status,403);
  const siteResult=await invoke("/api/supervision/sites",adminA,"POST",{name:"Édifice Alpha",city:"Montréal"});
  assert.equal(siteResult.status,201,JSON.stringify(siteResult.payload));
  const siteA=siteResult.payload.site;
  assert.equal((await invoke("/api/supervision/sites",adminA,"POST",{name:"édifice alpha",city:"Montréal"})).status,409,"duplicate tenant site must be rejected");
  {
    const createdB=await invoke("/api/supervision/sites",adminB,"POST",{name:"Édifice Alpha",city:"Québec"});
    assert.equal(createdB.status,201,"other tenant may have same site name");
    for(const [supervisor,id,city,name] of [
      [adminA,siteA.id,"Montréal","édifice alpha"],[adminB,createdB.payload.site.id,"Québec","éDIFICE ALPHA"],
    ]){
      const review=lookup=>invoke("/api/supervision/sites/review",supervisor,"POST",lookup);
      assert.deepEqual(await review({name}),{status:200,payload:{lookup:{name},site:{id,name:"Édifice Alpha",city,active:true}}});
      const plain={name:"edifice alpha"};
      assert.deepEqual(await review(plain),{status:200,payload:{lookup:plain,site:null}});
    }
  }
  assert.deepEqual((await invoke("/api/supervision/sites",adminA)).payload.sites.map(item=>item.city),["Montréal"],"cross-tenant site must not leak");
  assert.equal((await invoke("/api/supervision/sites",adminB,"PATCH",{id:siteA.id,action:"setActive",active:false})).status,404,"cannot deactivate another tenant site");
  {
    const tenant="tenant-site-directory",path="/api/supervision/sites";
    const supervisor=await session("directory-planner",tenant,"globesecure_supervisor");
    const directory=(query="")=>invoke(path+query,supervisor);
    const review=(lookup,cookie=supervisor)=>invoke(path+"/review",cookie,"POST",lookup);
    // Names are unique within a tenant. Insert shared prefixes in reverse order and reuse a name elsewhere.
    const {rows:managed}=await pool.query(`
      INSERT INTO gs_sites(tenant_id,name,city,active,created_by_sub)
      SELECT $1,'Directory '||lpad(n::text,3,'0'),'Sample city',n<=500 AND n%5<>0,'directory-planner'
      FROM generate_series(502,1,-1) AS series(n) RETURNING id,name,city,active,
        to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS version`,[tenant]);
    managed.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    const sites=managed.map(({id,name,city,active})=>({id,name,city,active}));
    const {rows:[foreign]}=await pool.query(`
      INSERT INTO gs_sites(tenant_id,name,city,created_by_sub)
      VALUES('tenant-site-foreign',$1,'Other city','other-planner') RETURNING id`,[sites[0].name]);
    const active=sites.filter(s=>s.active);
    assert.equal(active.length,400);
    assert.equal((await directory()).status,422,"the unpaged request still refuses more than 500 sites");
    for(const role of ["globesecure_agent","globesecure_client"]){
      const cookie=await session("directory-reader",tenant,role);
      assert.equal((await invoke(path+"?view=active",cookie)).status,403);
      assert.equal((await review({id:sites[0].id},cookie)).status,403);
    }
    for(const [view,expected] of [["all",managed],["active",active]]){
      let after="";
      for(let offset=0;offset<expected.length;offset+=100){
        const page=await directory("?view="+view+after);
        assert.equal(page.status,200);
        const next=offset+100<expected.length?expected[offset+99].id:null;
        assert.deepEqual(page.payload,{sites:expected.slice(offset,offset+100),next_after:next,selected:null});
        after="&after="+page.payload.next_after;
      }
      for(const id of [foreign.id,"11111111-2222-4333-8444-555555555555"])
        assert.equal((await directory("?view="+view+"&after="+id)).status,404);
    }
    const inactive=sites.find(s=>!s.active),offPage=active.at(-1);
    // Search text stays in the header. The selected site remains independent of the filtered page.
    const searchHeader=(query,raw,cookie=supervisor)=>invoke(path+query,cookie,"GET",undefined,{"X-Site-Search":raw});
    const searchSites=(query,text,cookie)=>searchHeader(query,encodeURIComponent(text),cookie);
    for(const [view,rows] of [["all",managed],["active",active]]){
      const matches=rows.filter(row=>row.name.includes("1"));
      assert.ok(matches.length>100);
      const selected=view==="active"?offPage:null;
      const query="?view="+view+(selected?"&selected="+selected.id:"");
      for(let start=0;start<matches.length;start+=100){
        const after=start?"&after="+matches[start-1].id:"";
        const next_after=start+100<matches.length?matches[start+99].id:null;
        assert.deepEqual(await searchSites(query+after," 1 "),{status:200,payload:{
          search:"1",sites:matches.slice(start,start+100),selected,next_after
        }});
      }
      for(const anchor of [offPage.id,foreign.id]){
        assert.equal((await searchSites(query+"&after="+anchor,"1")).status,404);
      }
      for(const search of ["%","_","Other city","x".repeat(140)]){
        assert.deepEqual(await searchSites(query,search),{status:200,payload:{search,sites:[],selected,next_after:null}});
      }
      assert.deepEqual(await searchSites(query,"ToRy 00"),{status:200,payload:{
        search:"ToRy 00",sites:rows.filter(row=>row.name.includes("tory 00")),selected,next_after:null
      }});
    }
    const localSite={id:siteA.id,name:siteA.name,city:"Montréal",active:true};
    for(const [cookie,search,expected] of [[adminA,"MONTRÉAL",[localSite]],[adminA,"TrÉ",[localSite]],[adminB,"MONTRÉAL",[]]]){
      assert.deepEqual(await searchSites("?view=active","  "+search.normalize("NFD")+" ",cookie),
        {status:200,payload:{search,sites:expected,selected:null,next_after:null}});
    }
    for(const invalid of ["","%20%20","%","%C3%28","x".repeat(141)]){
      assert.equal((await searchHeader("?view=all",invalid)).status,400);
    }
    assert.equal((await searchSites("","Directory")).status,400);
    assert.equal((await directory("?view=active&after="+inactive.id)).status,404);
    for(const [id,selected] of [[offPage.id,offPage],[foreign.id,null],[inactive.id,null]]){
      const page=await directory("?view=active&selected="+id);
      assert.equal(page.status,200);
      assert.deepEqual(page.payload,{sites:active.slice(0,100),next_after:active[99].id,selected});
    }
    const id=active[0].id;
    const end=await directory("?view=active&after="+offPage.id+"&selected="+id);
    assert.deepEqual(end,{status:200,payload:{sites:[],next_after:null,selected:active[0]}});
    for(const query of ["after="+id,"view=bad","view=all&extra=1","view=all&view=active","view=all&after=bad",
      "view=all&after="+id+"&after="+id,"view=all&selected="+id,"view=active&selected=bad",
      "view=active&selected="+id+"&selected="+id])assert.equal((await directory("?"+query)).status,400,query);

    // A review reads one stored row, including inactive sites beyond the directory's first page.
    const shared={name:sites[0].name.toUpperCase()};
    const otherPlanner=await session("other-planner","tenant-site-foreign","globesecure_supervisor");
    assert.deepEqual(await review(shared,otherPlanner),{status:200,payload:{lookup:shared,
      site:{id:foreign.id,name:sites[0].name,city:"Other city",active:true}}});
    for(const [lookup,site] of [
      [shared,sites[0]],[{id:offPage.id},offPage],[{name:offPage.name.toLowerCase()},offPage],
      [{id:sites.at(-1).id},sites.at(-1)],[{name:inactive.name},inactive],
      [{id:foreign.id},null],[{id:"11111111-2222-4333-8444-555555555555"},null],
      [{name:"Directory %"},null],[{name:"abc"},null],[{name:"x".repeat(140)},null],
    ])assert.deepEqual(await review(lookup),{status:200,payload:{lookup,site}});
    for(const invalid of [
      {},[],{id:null},{id:"bad"},{id:[id]},{id,name:sites[0].name},{id,active:false},
      {name:["Directory 001"]},{name:"ab"},{name:"x".repeat(141)},{name:" "+offPage.name},
      {name:offPage.name+" "},{name:offPage.name,tenant_id:"tenant-site-foreign"},
    ])assert.equal((await review(invalid)).status,400);
    assert.equal((await invoke(path+"/review?view=all",supervisor,"POST",{id})).status,400);

    // A return to the original state cannot make an earlier management page current again.
    const readSite=async()=>{
      const page=await directory("?view=all");
      assert.equal(page.status,200);
      const row=page.payload.sites.find(site=>site.id===id);
      assert.match(row.version,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
      return row;
    };
    const toggle=(active,expectedVersion,siteId=id)=>invoke(path,supervisor,"PATCH",
      {id:siteId,action:"setActive",active,expectedVersion});
    const original=await readSite();
    for(const invalid of [null,0,[original.version],original.version.slice(0,23)+"Z","2027-02-29T09:00:00.123456Z"]){
      assert.equal((await toggle(false,invalid)).status,400);
    }
    assert.equal((await toggle(false,original.version,foreign.id)).status,404);
    const lastDigit=Number(original.version.at(-2));
    const adjacent=original.version.slice(0,-2)+(lastDigit===9?8:lastDigit+1)+"Z";
    assert.equal((await toggle(false,adjacent)).status,409,"no rounding to milliseconds");
    assert.deepEqual(await readSite(),original);
    let current=original;
    for(const enabled of [false,true]){
      const result=await toggle(enabled,current.version);
      assert.equal(result.status,200);
      const fresh=await readSite();
      assert.ok(fresh.version>current.version);
      assert.deepEqual(fresh,{...sites[0],active:enabled,version:fresh.version});
      assert.deepEqual(result.payload,{site:{...sites[0],active:enabled,updated_at:fresh.version.slice(0,23)+"Z"}});
      const stale=await toggle(!enabled,original.version);
      assert.equal(stale.status,409);
      assert.equal(stale.payload.code,"STALE_SITE");
      assert.deepEqual(await readSite(),fresh);
      current=fresh;
    }
    const {rows:audit}=await pool.query(`
      SELECT action FROM gs_audit WHERE tenant_id=$1 AND action IN ('site.deactivate','site.reactivate')
      ORDER BY id`,[tenant]);
    assert.deepEqual(audit,[{action:"site.deactivate"},{action:"site.reactivate"}]);
  }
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
  assert.equal(matchesAssignmentReceipt(payload,siteA.name,created.status,created.payload),true);
  assert.equal(matchesAssignmentReceipt(payload,payload.siteLabel,created.status,created.payload),false);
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
  const submittedEdit={...reschedule,expectedRevision:"0"};
  assert.ok(matchesAssignmentReceipt(submittedEdit,siteA.name,changed.status,changed.payload));
  assert.equal(matchesAssignmentReceipt(submittedEdit,siteA.name,changed.status,created.payload),false);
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
  assert.deepEqual(Object.keys(history.payload),["events"]);
  assert.equal(history.payload.events.length,1);
  assert.equal(history.payload.events[0].current_values.title,"Surveillance du soir");
  {
    const tenant="tenant-reschedule-race",agentSub="race-agent",path="/api/supervision/assignments";
    const actors=["planner-one","planner-two"];
    const writers=await Promise.all(actors.map(sub=>session(sub,tenant,"globesecure_supervisor")));
    await pool.query("INSERT INTO gs_agent_roster(tenant_id,agent_sub) VALUES($1,$2)",[tenant,agentSub]);
    const at=hour=>new Date(begins.getTime()+hour*3600_000).toISOString();
    const slot=hour=>({agentSub,title:"Watch "+hour,siteId:null,siteLabel:"Test site",startsAt:at(hour),endsAt:at(hour+1)});
    const original=slot(0),changes=[slot(2),slot(4)];
    const created=await invoke(path,writers[0],"POST",original);
    assert.equal(created.status,201);
    const assignmentId=created.payload.assignment.id;
    const untouched=await invoke(path,writers[0],"POST",slot(8));
    assert.equal(untouched.status,201);
    async function reload(writer){
      const result=await invoke(path,writers[writer]);
      assert.equal(result.status,200);
      const [entry,other]=result.payload.assignments;
      assert.equal(entry.id,assignmentId);
      assert.equal(other.id,untouched.payload.assignment.id);
      assert.equal(other.revision,"0","a change affects only its own assignment");
      return entry;
    }
    const edit=(writer,expectedRevision)=>invoke(path+"/reschedule",writers[writer],"POST",{
      ...changes[writer],assignmentId,expectedRevision
    });
    const initial=await reload(0);
    assert.equal(initial.revision,"0");
    for(const invalid of [null,0,["0"],"","00","-1","bad"])assert.equal((await edit(0,invalid)).status,400);
    const otherView=await reload(1);
    assert.deepEqual(otherView,initial,"invalid revisions must not change the assignment");
    const attempts=await Promise.all([edit(0,initial.revision),edit(1,otherView.revision)]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    const winner=attempts.findIndex(r=>r.status===200),loser=1-winner;
    assert.equal(attempts[loser].payload.code,"STALE_ASSIGNMENT");
    async function checkWrites(order){
      const events=await pool.query(
        "SELECT actor_sub,previous_values,current_values FROM gs_assignment_changes WHERE tenant_id=$1 AND assignment_id=$2 ORDER BY id",
        [tenant,assignmentId]);
      assert.deepEqual(events.rows,order.map((writer,i)=>({
        actor_sub:actors[writer],previous_values:i?changes[order[i-1]]:original,current_values:changes[writer]
      })));
      const audit=await pool.query("SELECT actor_sub FROM gs_audit WHERE tenant_id=$1 AND action='assignment.reschedule' ORDER BY id",[tenant]);
      assert.deepEqual(audit.rows.map(r=>r.actor_sub),order.map(i=>actors[i]));
    }
    const updated=(writer,revision)=>({...initial,revision,title:changes[writer].title,
      starts_at:changes[writer].startsAt,ends_at:changes[writer].endsAt});
    const fresh=await reload(loser);
    assert.deepEqual(fresh,updated(winner,"1"));
    const {created_at:createdAt,...latest}=fresh;
    assert.deepEqual(await invoke(path+"?review="+assignmentId,writers[loser]),
      {status:200,payload:{assignment:latest}});
    // An older client cannot sidestep the conflict by omitting the revision.
    const unversioned=await invoke(path+"/reschedule",writers[loser],"POST",{...changes[loser],assignmentId});
    assert.equal(unversioned.status,409);
    assert.equal(unversioned.payload.code,"STALE_ASSIGNMENT");
    assert.deepEqual(Object.keys(unversioned.payload).sort(),["code","error"]);
    assert.deepEqual(await reload(loser),fresh);
    await checkWrites([winner]);
    assert.equal((await edit(loser,fresh.revision)).status,200);
    assert.deepEqual(await reload(winner),updated(loser,"2"));
    await checkWrites([winner,loser]);

    // Race an initial edit from an older form against a versioned one.
    // Whichever waits for the row lock must see the winning history entry.
    const secondId=untouched.payload.assignment.id;
    const legacy={...slot(10),assignmentId:secondId};
    const modern={...slot(12),assignmentId:secondId,expectedRevision:"0"};
    const send=(writer,change)=>invoke(path+"/reschedule",writers[writer],"POST",change);
    const mixed=await Promise.all([send(0,legacy),send(1,modern)]);
    assert.deepEqual(mixed.map(r=>r.status).sort(),[200,409]);
    const firstWriter=mixed.findIndex(r=>r.status===200);
    assert.equal(mixed[1-firstWriter].payload.code,"STALE_ASSIGNMENT");
    const reread=()=>invoke(path+"?review="+secondId,writers[0]);
    const saved=await reread();
    assert.equal(saved.payload.assignment.revision,"1");
    assert.equal(saved.payload.assignment.title,firstWriter===0?legacy.title:modern.title);
    for(const input of [legacy,modern]){
      const replay=await send(0,input);
      assert.equal(replay.status,409);
      assert.equal(replay.payload.code,"STALE_ASSIGNMENT");
    }
    assert.deepEqual(await reread(),saved);
    const writes=await pool.query(`SELECT
      (SELECT count(*)::int FROM gs_assignment_changes WHERE tenant_id=$1 AND assignment_id=$2) AS changes,
      (SELECT count(*)::int FROM gs_audit WHERE tenant_id=$1 AND action='assignment.reschedule') AS audits`,
      [tenant,secondId]);
    assert.deepEqual(writes.rows,[{changes:1,audits:3}]);
    const reopened=await send(1,{...slot(14),assignmentId:secondId,expectedRevision:saved.payload.assignment.revision});
    assert.equal(reopened.status,200);
    assert.equal((await reread()).payload.assignment.revision,"2");
  }
  {
    const tenant="tenant-long-history",agentSub="history-agent",path="/api/supervision/assignments";
    const supervisor=await session("history-reviewer",tenant,"globesecure_supervisor");
    await pool.query("INSERT INTO gs_agent_roster(tenant_id,agent_sub) VALUES($1,$2)",[tenant,agentSub]);
    const schedule={agentSub,siteLabel:"History site",startsAt:begins.toISOString(),endsAt:ends.toISOString()};
    const current=await invoke(path,supervisor,"POST",{...schedule,title:"Duty 103"});
    const other=await invoke(path,supervisor,"POST",{...schedule,title:"Other duty",startsAt:revisedStarts,endsAt:revisedEnds});
    assert.equal(current.status,201);
    assert.equal(other.status,201);
    const assignmentId=current.payload.assignment.id;
    // Insert the oldest record last. The other 102 timestamps tie across the page boundary.
    const {rows}=await pool.query(`
      WITH inserted AS (
        INSERT INTO gs_assignment_changes(tenant_id,assignment_id,actor_sub,previous_values,current_values,changed_at)
        SELECT $1,CASE WHEN n=104 THEN $3::uuid ELSE $2::uuid END,'history-reviewer',
          $4::jsonb||jsonb_build_object('title','Duty '||(n-1)),$4::jsonb||jsonb_build_object('title','Duty '||n),
          now()-CASE WHEN n=1 THEN interval '2 hours' ELSE interval '1 hour' END
        FROM generate_series(1,104) AS series(n) ORDER BY n=1,n
        RETURNING id,assignment_id,actor_sub,previous_values,current_values,changed_at
      ) SELECT actor_sub,previous_values,current_values,changed_at FROM inserted
        WHERE assignment_id=$2 ORDER BY changed_at DESC,id DESC`,
      [tenant,assignmentId,other.payload.assignment.id,JSON.stringify({...schedule,siteId:null})]);
    const expected=rows.map(row=>({...row,changed_at:row.changed_at.toISOString()}));
    assert.equal(expected.length,103);
    const history=(query="",cookie=supervisor)=>invoke(path+"/history?id="+assignmentId+query,cookie);
    assert.equal((await history()).status,422,"legacy history must not return partial results");
    assert.equal((await history("&page=1",adminB)).status,404);
    for(const query of ["&page=0","&page=bad","&page=2","&page=2&revision=bad","&page=1&page=1","&revision=103"])
      assert.equal((await history(query)).status,400,query);
    const first=await history("&page=1");
    assert.deepEqual(first,{status:200,payload:{assignment_id:assignmentId,events:expected.slice(0,100),revision:"103",page:1,has_more:true}});
    const query={id:assignmentId,page:1,revision:null,minimumRevision:"103"};
    assert.ok(validHistoryPage(first.payload,query));
    assert.equal(validHistoryPage(first.payload,{...query,id:other.payload.assignment.id}),false);
    assert.equal((await history("&page=3&revision=103")).status,404);
    const next="&page=2&revision="+first.payload.revision;
    assert.deepEqual(await history(next),{status:200,payload:{assignment_id:assignmentId,events:expected.slice(100),revision:"103",page:2,has_more:false}});
    const edit=await invoke(path+"/reschedule",supervisor,"POST",{
      ...schedule,assignmentId,title:"Duty 104",expectedRevision:first.payload.revision
    });
    assert.equal(edit.status,200);
    assert.equal((await history(next)).status,409,"do not mix pages from different revisions");
    const fresh=await history("&page=1");
    assert.equal(fresh.payload.revision,"104");
    assert.equal(fresh.payload.events[0].current_values.title,"Duty 104");
    assert.deepEqual(fresh.payload.events.slice(1),expected.slice(0,99));
    assert.deepEqual((await history("&page=2&revision=104")).payload.events,expected.slice(99));
  }
  {
    // Keep the transaction's clock fixed. The first duty is still future
    // against now() even after wall time has crossed its start. Exercise
    // the production UPDATE without sleeps or an external clock change.
    const tx=await pool.connect();
    const tenant="tenant-start-boundary",agentSub="boundary-agent";
    try{
      await tx.query("BEGIN");
      await tx.query("INSERT INTO gs_agent_roster(tenant_id,agent_sub) VALUES($1,$2)",[tenant,agentSub]);
      const insert=async offset=>(await tx.query(`
        INSERT INTO gs_assignments(tenant_id,agent_sub,title,site_label,starts_at,ends_at,created_by_sub)
        VALUES($1,$2,'Original duty','Test site',now()+$3::interval,now()+$3::interval+interval '1 hour','planner')
        RETURNING id`,[tenant,agentSub,offset])).rows[0].id;
      const begun=await insert("1 microsecond");
      const future=await insert("6 hours");
      const lock=await tx.query(`
        SELECT starts_at>now() AS future_at_begin,starts_at<=clock_timestamp() AS started
        FROM gs_assignments WHERE tenant_id=$1 AND id=$2 FOR UPDATE`,[tenant,begun]);
      assert.deepEqual(lock.rows,[{future_at_begin:true,started:true}]);
      const desired={assignmentId:begun,agentSub,title:"Changed duty",siteId:null,
        startsAt:begins.toISOString(),endsAt:ends.toISOString()};
      assert.equal(await updateFutureAssignment(tx,tenant,desired,"Test site"),null);
      const original=await tx.query("SELECT title FROM gs_assignments WHERE tenant_id=$1 AND id=$2",[tenant,begun]);
      assert.deepEqual(original.rows,[{title:"Original duty"}]);
      await tx.query("SELECT id FROM gs_assignments WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[tenant,future]);
      const updated=await updateFutureAssignment(tx,tenant,{...desired,assignmentId:future},"Test site");
      assert.equal(updated.id,future);
      assert.equal(updated.title,desired.title);
    }finally{
      try{await tx.query("ROLLBACK");}finally{tx.release();}
    }
  }
  const gammaSchedule={...payload,agentSub:"agent-gamma",title:"Garde en parallèle",startsAt:revisedStarts,endsAt:revisedEnds};
  const gammaCreated=await invoke("/api/supervision/assignments",adminA,"POST",gammaSchedule);
  assert.equal(gammaCreated.status,201,JSON.stringify(gammaCreated.payload));
  const overlap=await invoke("/api/supervision/assignments/reschedule",adminA,"POST",{
    ...reschedule,agentSub:"agent-gamma",expectedRevision:"1"
  });
  assert.equal(overlap.status,409,"reassignment cannot double-book the new agent");
  assert.equal(overlap.payload.code,undefined,"reach the overlap check with the current revision");
  assert.equal((await invoke("/api/agent/assignments",clientA)).status,403,"client cannot see agent private schedules");
  const assigned=await invoke("/api/agent/assignments",agentA);
  assert.equal(assigned.status,200);
  assert.equal(assigned.payload.assignments.length,1);
  assert.equal((await invoke("/api/agent/assignments",agentB)).payload.assignments.length,0,"agent B cannot see agent A");
  {
    const tenant="tenant-agenda",agent="agenda-owner",otherAgent="agenda-colleague",otherTenant="tenant-elsewhere";
    const owner=await session(agent,tenant,"globesecure_agent");
    const agenda=(query="")=>invoke("/api/agent/assignments"+query,owner);
    const identities=[tenant,agent,otherAgent,otherTenant];
    await pool.query("INSERT INTO gs_agent_roster(tenant_id,agent_sub) VALUES($1,$2),($1,$3),($4,$2)",identities);
    // Cancelled slots tie across the page boundary, down to the PostgreSQL microsecond.
    const {rows:visible}=await pool.query(`
      WITH slots AS (
        SELECT n,CASE n WHEN 1 THEN now()-interval '6 days' WHEN 102 THEN now()+interval '2 days'
          ELSE date_trunc('second',now())+interval '1 day 500 microseconds' END AS start_time,
          n BETWEEN 2 AND 101 AS cancelled FROM generate_series(1,102) AS series(n)
      )
      INSERT INTO gs_assignments(tenant_id,agent_sub,title,site_label,starts_at,ends_at,status,created_by_sub,cancelled_by_sub,cancelled_at)
      SELECT $1,$2,'Shift '||n,'Agenda site',start_time,start_time+interval '1 hour',
        CASE WHEN cancelled THEN 'cancelled' ELSE 'scheduled' END,'planner',
        CASE WHEN cancelled THEN 'planner' END,CASE WHEN cancelled THEN now() END FROM slots
      RETURNING id,title,site_label,starts_at,ends_at,status`,[tenant,agent]);
    const {rows:hidden}=await pool.query(`
      INSERT INTO gs_assignments(tenant_id,agent_sub,title,site_label,starts_at,ends_at,created_by_sub) VALUES
        ($1,$2,'Expired','Private site',now()-interval '7 days 1 hour',now()-interval '7 days'+interval '1 hour','planner'),
        ($1,$3,'Other agent','Private site',now(),now()+interval '1 hour','planner'),
        ($4,$2,'Other tenant','Private site',now(),now()+interval '1 hour','planner')
      RETURNING id`,identities);
    const expected=visible.sort((a,b)=>a.starts_at-b.starts_at||a.id.localeCompare(b.id))
      .map(row=>({...row,starts_at:row.starts_at.toISOString(),ends_at:row.ends_at.toISOString()}));
    const first=await agenda();
    assert.equal(first.status,200);
    assert.deepEqual(first.payload,{assignments:expected.slice(0,100),next_after:expected[99].id});
    const last=await agenda("?after="+first.payload.next_after);
    assert.equal(last.status,200);
    assert.deepEqual(last.payload,{assignments:expected.slice(100),next_after:null});
    const notices=await agenda("?view=updates&after="+first.payload.next_after);
    assert.equal(notices.status,200);
    assert.equal(notices.payload.after,first.payload.next_after);
    assert.ok(validAgentAgenda(notices.payload,[null,first.payload.next_after]));
    assert.deepEqual(notices.payload.assignments,last.payload.assignments);
    assert.equal(notices.payload.has_more_updates,true);
    assert.deepEqual(notices.payload.updates.map(item=>item.id),expected.slice(0,10).map(item=>item.id),
      "tied notices are stable across pages and scoped to the current agent");
    assert.equal(notices.payload.updates[0].kind,"created");
    assert.ok(notices.payload.updates.slice(1).every(item=>item.kind==="cancelled"));
    assert.deepEqual((await agenda("?view=updates")).payload.updates,notices.payload.updates);
    assert.equal((await agenda("?view=updates&after="+hidden[0].id)).status,404);
    assert.equal((await agenda("?view=updates&view=updates")).status,400);
    const exact=await agenda("?after="+expected[1].id);
    assert.equal(exact.status,200);
    assert.deepEqual(exact.payload,{assignments:expected.slice(2),next_after:null},"exactly 100 remaining");
    const exhausted=await agenda("?after="+expected.at(-1).id);
    assert.equal(exhausted.status,200);
    assert.deepEqual(exhausted.payload,{assignments:[],next_after:null});
    const exhaustedAgenda=await agenda("?view=updates&after="+expected.at(-1).id.toUpperCase());
    assert.equal(exhaustedAgenda.status,200);
    assert.ok(validAgentAgenda(exhaustedAgenda.payload,[null,expected.at(-1).id]));
    assert.deepEqual(exhaustedAgenda.payload.assignments,[]);
    assert.deepEqual(exhaustedAgenda.payload.updates,notices.payload.updates);
    assert.equal(validAgentAgenda(exhaustedAgenda.payload,[null]),false);
    for(const {id} of hidden)assert.equal((await agenda("?after="+id)).status,404,"cursor must belong to the visible agenda");
    assert.equal((await agenda("?after="+siteA.id)).status,404,"missing assignment cursor");
    const after="?after="+first.payload.next_after;
    for(const query of ["?after=","?after=bad","?limit=100",after+"&after="+expected[1].id])
      assert.equal((await agenda(query)).status,400,query);

    // This agent has 100 cancelled shifts between two scheduled slots.
    // Put one scheduled slot across local midnight and the other just
    // outside the chosen day. The latter must not be accepted as a cursor.
    const {rows:[{day,empty_day}]}=await pool.query(`
      SELECT to_char(d+4,'YYYY-MM-DD') AS day,to_char(d+7,'YYYY-MM-DD') AS empty_day
      FROM (SELECT (now() AT TIME ZONE 'America/Toronto')::date AS d) local_day`);
    await pool.query(`
      WITH limits AS (
        SELECT ($4::date::timestamp AT TIME ZONE 'America/Toronto') AS lo,
               (($4::date+1)::timestamp AT TIME ZONE 'America/Toronto') AS hi
      )
      UPDATE gs_assignments a SET
        starts_at=CASE WHEN id=$2 THEN lo-interval '1 hour' WHEN id=$3 THEN hi ELSE lo+interval '6 hours' END,
        ends_at=CASE WHEN id=$2 THEN lo+interval '1 millisecond' WHEN id=$3 THEN hi+interval '1 hour'
                     ELSE lo+interval '7 hours' END
      FROM limits WHERE a.tenant_id=$1 AND a.agent_sub=$5 AND a.id=ANY($6::uuid[])`,
      [tenant,expected[0].id,expected.at(-1).id,day,agent,expected.map(row=>row.id)]);
    const scope="?view=updates&day="+day;
    const morning=await agenda(scope);
    assert.equal(morning.status,200);
    assert.ok(validAgentAgenda(morning.payload,[null],day));
    assert.equal(morning.payload.after,null);
    assert.equal(morning.payload.next_after,expected[99].id);
    const rest=await agenda(scope+"&after="+morning.payload.next_after);
    assert.equal(rest.status,200);
    assert.ok(validAgentAgenda(rest.payload,[null,expected[99].id],day));
    assert.equal(rest.payload.after,morning.payload.next_after);
    assert.equal(validAgentAgenda(rest.payload,[null],day),false);
    assert.equal(rest.payload.next_after,null);
    assert.deepEqual([...morning.payload.assignments,...rest.payload.assignments].map(row=>row.id),
      expected.slice(0,101).map(row=>row.id));
    for(const item of [...hidden,expected.at(-1)])
      assert.equal((await agenda(scope+"&after="+item.id)).status,404);
    const empty=await agenda("?view=updates&day="+empty_day);
    assert.equal(empty.status,200);
    assert.ok(validAgentAgenda(empty.payload,[null],empty_day));
    assert.deepEqual(empty.payload.assignments,[]);
    assert.deepEqual(empty.payload.updates,morning.payload.updates);
    assert.deepEqual(empty.payload.updates,(await agenda("?view=updates")).payload.updates);
    for(const query of ["?day="+day,scope+"&day="+day,"?view=updates&day=2027-02-29"])
      assert.equal((await agenda(query)).status,400);
  }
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
  {
    const url="/api/agent/assignments?view=updates";
    assert.equal((await invoke(url,clientA)).status,403);
    for(const cookie of [agentB,agentC]){
      const removed=await invoke(url,cookie);
      assert.equal(removed.status,200);
      assert.deepEqual(removed.payload.updates,[],"no notices for another tenant or the previous assignee");
    }
    const updated=(await invoke(url,agentA)).payload;
    assert.ok(validAgentAgenda(updated,[null]));
    assert.equal(updated.updates.length,2);
    assert.equal(updated.updates.find(item=>item.id===id).kind,"cancelled");
    assert.equal(updated.updates.find(item=>item.id===reassign.payload.assignment.id).kind,"changed");
    assert.equal(JSON.stringify(updated).includes("agent-gamma"),false,"no former agent identity");
  }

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
