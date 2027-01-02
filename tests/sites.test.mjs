import test from "node:test";
import assert from "node:assert/strict";
import {parseSite,parseSiteChange,validSiteId} from "../lib/sites.mjs";
const id="123e4567-e89b-42d3-a456-426614174000";
test("accepts only bounded site names",()=>{
  assert.deepEqual(parseSite({name:" Édifice Alpha ",city:" Montréal "}),{name:"Édifice Alpha",city:"Montréal"});
  assert.equal(parseSite({name:"  ",city:""}),null);
  assert.equal(parseSite({name:"B".repeat(141)}),null);
  assert.equal(parseSite({name:"Site\nInjection"}),null);
  assert.equal(parseSite({name:"Édifice",city:"B".repeat(121)}),null);
});
test("site lifecycle requires explicit boolean and UUID",()=>{
  assert.equal(validSiteId(id),true);
  assert.deepEqual(parseSiteChange({id,action:"setActive",active:false}),{id,active:false});
  assert.equal(parseSiteChange({id,action:"delete",active:false}),null);
  assert.equal(parseSiteChange({id,action:"setActive",active:"false"}),null);
  assert.equal(parseSiteChange({id:"../escape",action:"setActive",active:true}),null);
});

test("site changes preserve all six digits or reject the supplied version", () => {
  const change = { id, action: "setActive", active: false };
  for (const expectedVersion of ["2028-02-29T18:30:00.123000Z", "2028-02-29T18:30:00.123001Z"]) {
    assert.deepEqual(parseSiteChange({ ...change, expectedVersion }), { id, active: false, expectedVersion });
  }
  for (const expectedVersion of [undefined, null, 12, [], {}, "", "2028-02-29T18:30:00.123Z",
    "2027-02-29T18:30:00.123456Z", "2028-02-29T24:00:00.000000Z", "2028-02-29T18:30:00.123456-04:00",
    "2028-02-29T18:30:00.1234567Z", "0000-02-29T18:30:00.000000Z"]) {
    assert.equal(parseSiteChange({ ...change, expectedVersion }), null);
  }
});
