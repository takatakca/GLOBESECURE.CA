import test from "node:test";
import assert from "node:assert/strict";
import {parsePatrolSchedule,parsePatrolCancellation,patrolDueStatus,exportPatrolReport} from "../lib/patrol-schedule.mjs";
const now=Date.parse("2026-10-15T12:00:00Z");
const assignmentId="123e4567-e89b-42d3-a456-426614174000";
const checkpointId="123e4567-e89b-42d3-a456-426614174001";
const good={assignmentId,checkpointId,dueAt:"2026-10-15T14:00:00Z",graceMinutes:20};
test("bounded patrol schedules require explicit assignment, checkpoint, timezone and grace",()=>{
  assert.equal(parsePatrolSchedule(good,now)?.graceMinutes,20);
  for(const item of [
    {...good,dueAt:"2026-10-15T14:00:00"},
    {...good,dueAt:"2026-02-31T14:00:00Z"},
    {...good,assignmentId:"other-tenant"},
    {...good,graceMinutes:121},
    {...good,graceMinutes:"20"},
    {...good,dueAt:"2026-10-13T12:00:00Z"},
  ])assert.equal(parsePatrolSchedule(item,now),null);
});
test("schedule normalization preserves exact revisions and leaves legacy submissions unchanged",()=>{
  const normalized={...good,dueAt:"2026-10-15T14:00:00.000Z"};
  assert.deepEqual(parsePatrolSchedule(good,now),normalized);
  for(const expectedRevision of ["0","1","9007199254740993","9223372036854775807"]){
    const input={...good,dueAt:"2026-10-15T10:00-04:00",expectedRevision};
    assert.deepEqual(parsePatrolSchedule(input,now),{...normalized,expectedRevision});
  }
  for(const expectedRevision of [
    undefined,null,0,1,["1"],""," "," 1","1 ","1\n","00","01","-1","+1","1.0","1e2",
    "9223372036854775808","10000000000000000000",
  ])assert.equal(parsePatrolSchedule({...good,expectedRevision},now),null,String(expectedRevision));
});
test("checkpoint versions retain microseconds independently of the assignment revision",()=>{
  const normalized={...good,dueAt:"2026-10-15T14:00:00.000Z"};
  for(const revision of [{},{expectedRevision:"9007199254740993"}]){
    const input={...good,...revision};
    assert.deepEqual(parsePatrolSchedule(input,now),{...normalized,...revision});
    for(const expectedCheckpointVersion of ["2026-10-15T11:00:00.123456Z","2026-10-15T11:00:00.123457Z"]){
      assert.deepEqual(parsePatrolSchedule({...input,expectedCheckpointVersion},now),
        {...normalized,...revision,expectedCheckpointVersion});
    }
  }
});
test("a supplied invalid checkpoint version cannot silently fall back to a legacy schedule",()=>{
  const version="2026-10-15T11:00:00.123456Z";
  for(const expectedCheckpointVersion of [
    undefined,null,0,"",[version]," "+version,version+" ","2026-02-29T11:00:00.123456Z",
    "2026-10-15T11:00:00.123Z","2026-10-15T11:00:00.12345Z","2026-10-15T11:00:00.1234567Z",
    "2026-10-15T11:00:00.123456+00:00","2026-10-15T11:00:00.123456",
  ]){
    assert.equal(parsePatrolSchedule({...good,expectedCheckpointVersion},now),null);
    assert.equal(parsePatrolSchedule({...good,expectedRevision:"0",expectedCheckpointVersion},now),null);
  }
  assert.equal(parsePatrolSchedule({...good,expectedRevision:0,expectedCheckpointVersion:version},now),null);
});
test("schedule statuses distinguish due, overdue, completed and cancelled",()=>{
  const base={due_at:"2026-10-15T14:00:00Z",grace_minutes:15,status:"scheduled",visit_at:null};
  assert.equal(patrolDueStatus(base,now),"upcoming");
  assert.equal(patrolDueStatus(base,Date.parse("2026-10-15T13:55:00Z")),"due");
  assert.equal(patrolDueStatus(base,Date.parse("2026-10-15T14:16:00Z")),"overdue");
  assert.equal(patrolDueStatus({...base,visit_at:"2026-10-15T14:02:00Z"},now),"completed");
  assert.equal(patrolDueStatus({...base,status:"cancelled"}),"cancelled");
  assert.equal(patrolDueStatus({...base,assignment_status:"cancelled"}),"cancelled");
  assert.equal(patrolDueStatus({...base,checkpoint_active:false},Date.parse("2026-10-15T14:30:00Z")),"suspended");
  assert.equal(patrolDueStatus({...base,site_active:false},Date.parse("2026-10-15T14:30:00Z")),"suspended");
  assert.equal(patrolDueStatus({...base,visit_at:"2026-10-15T14:02:00Z",checkpoint_active:false}),"completed");
});
test("cancellation rejects unexpected actions and IDs",()=>{
  assert.deepEqual(parsePatrolCancellation({id:assignmentId,action:"cancel"}),{id:assignmentId});
  assert.equal(parsePatrolCancellation({id:"/other",action:"cancel"}),null);
  assert.equal(parsePatrolCancellation({id:assignmentId,action:"delete"}),null);
});

test("CSV report escapes formula injection, quotes and contains explicit current state",()=>{
  const csv=exportPatrolReport([{site_name:"=HYPERLINK(1)",checkpoint_label:'Porte "A"',assignment_title:"Ronde",agent_sub:"agent-x",due_at:new Date(now),grace_minutes:15,display_status:"overdue",visit_at:null}]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"\'=HYPERLINK(1)"'));
  assert.ok(csv.includes('"Porte ""A"""'));
  assert.ok(csv.includes('"overdue"'));
  assert.ok(!csv.includes("undefined"));
});
