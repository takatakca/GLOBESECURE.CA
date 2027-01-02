import test from "node:test";
import assert from "node:assert/strict";
import {matchesAssignmentRevision,parseReschedule} from "../lib/reschedule.mjs";
const valid={assignmentId:"123e4567-e89b-42d3-a456-426614174000",agentSub:"agent-1",title:"Protection de nuit",siteId:"123e4567-e89b-42d3-a456-426614174001",startsAt:"2026-10-16T18:00:00Z",endsAt:"2026-10-17T02:00:00Z"};
const now=Date.parse("2026-10-15T12:00:00Z");
test("a supplied revision is exact decimal int8 text, including the initial zero",()=>{
  assert.equal(Object.hasOwn(parseReschedule(valid,now),"expectedRevision"),false);
  for(const expectedRevision of ["0","1","9007199254740993","9223372036854775807"]){
    assert.equal(parseReschedule({...valid,expectedRevision},now)?.expectedRevision,expectedRevision);
  }
  for(const expectedRevision of [undefined,null,true,0,1,["0"],{},""," 0","0 ","+1","-1","01","1.0","1e2","9223372036854775808","10000000000000000000"]){
    assert.equal(parseReschedule({...valid,expectedRevision},now),null);
  }
});
test("rescheduling validates ID, site and date boundaries",()=>{
  assert.equal(parseReschedule(valid,now)?.assignmentId,valid.assignmentId);
  assert.equal(parseReschedule({...valid,assignmentId:"another-tenant"},now),null);
  assert.equal(parseReschedule({...valid,siteId:"invalid"},now),null);
  assert.equal(parseReschedule({...valid,endsAt:"2026-10-19T02:00:00Z"},now),null);
});
test("an omitted revision authorizes only the first reschedule",()=>{
  const legacy=parseReschedule(valid,now);
  assert.equal(matchesAssignmentRevision(legacy,"0"),true);
  assert.equal(matchesAssignmentRevision(legacy,"1"),false);
  assert.equal(matchesAssignmentRevision({...legacy,expectedRevision:undefined},"0"),false);
});
test("an explicit revision must match exactly even above the safe integer range",()=>{
  const revisions=["0","1","9007199254740992","9007199254740993","9223372036854775806","9223372036854775807"];
  for(const expectedRevision of revisions){
    const desired=parseReschedule({...valid,expectedRevision},now);
    for(const current of revisions){
      assert.equal(matchesAssignmentRevision(desired,current),expectedRevision===current);
    }
  }
});
test("malformed or overflowing versions never match, even if both sides are identical",()=>{
  const legacy=parseReschedule(valid,now);
  const initial=parseReschedule({...valid,expectedRevision:"0"},now);
  for(const invalid of [undefined,null,false,0,["0"],"","00"," 0","0 ","+0","-1","1.0","1e2","9223372036854775808"]){
    const malformed={...legacy,expectedRevision:invalid};
    assert.equal(matchesAssignmentRevision(legacy,invalid),false);
    assert.equal(matchesAssignmentRevision(initial,invalid),false);
    assert.equal(matchesAssignmentRevision(malformed,"0"),false);
    assert.equal(matchesAssignmentRevision(malformed,invalid),false);
  }
});
