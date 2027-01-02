import test from "node:test";
import assert from "node:assert/strict";
import { parseApproval } from "../lib/approval.mjs";
const valid={shiftId:"123e4567-e89b-42d3-a456-426614174000",action:"approve",note:"Pointages vérifiés",expectedVersion:"0"};
test("accepts explicit approval and reversal",()=>{
  assert.equal(parseApproval(valid)?.status,"approved");
  assert.equal(parseApproval({...valid,action:"revoke"})?.status,"revoked");
});
test("review versions are required, canonical and never rounded",()=>{
  const {expectedVersion:omitted,...legacy}=valid;
  assert.equal(parseApproval(legacy),null);
  for(const expectedVersion of ["0","1","9007199254740993","9223372036854775807"])
    assert.equal(parseApproval({...valid,expectedVersion}).expectedVersion,expectedVersion);
  for(const expectedVersion of [null,undefined,0,1,["0"],{},"","00","-1"," 1","1.2","1e2","9223372036854775808"])
    assert.equal(parseApproval({...valid,expectedVersion}),null);
});
test("rejects invalid actions and unbounded notes",()=>{
  for(const item of [{...valid,action:"edit-hours"},{...valid,shiftId:"not-uuid"},{...valid,note:"x".repeat(501)}])
    assert.equal(parseApproval(item),null);
});
