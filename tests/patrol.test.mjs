import test from "node:test";
import assert from "node:assert/strict";
import {reconcileCheckpointReceipt} from "../lib/checkpoint-version.mjs";
import {issueCheckpointCode,checkpointDigest,parseCheckpoint,parseCheckpointToggle,parseCheckpointRotation,parseVisit} from "../lib/patrol.mjs";
const id="123e4567-e89b-42d3-a456-426614174000";
const version="2027-01-01T23:59:59.123456Z";
test("a known newer checkpoint permanently hides its previous receipt",()=>{
  const receipt={id,version,code:"synthetic"};
  const point={id,version,active:true};
  assert.equal(reconcileCheckpointReceipt(null,[point]),null);
  assert.equal(reconcileCheckpointReceipt(receipt,[point]),receipt);
  assert.equal(reconcileCheckpointReceipt(receipt,[{...point,id:"elsewhere"}]),receipt);
  for(const newer of [{...point,active:false},{...point,version:"2027-01-01T23:59:59.123457Z"}]){
    const discarded=reconcileCheckpointReceipt(receipt,[newer]);
    assert.deepEqual(discarded,{outdated:true});
    assert.deepEqual(reconcileCheckpointReceipt(discarded,[point]),discarded);
  }
});
test("checkpoint bearer code is 192-bit random and only a digest is stored",()=>{
  const a=issueCheckpointCode(),b=issueCheckpointCode();
  assert.equal(a.length,32);assert.notEqual(a,b);
  assert.match(checkpointDigest(a),/^[a-f0-9]{64}$/);
  assert.notEqual(checkpointDigest(a),checkpointDigest(b));
  assert.equal(checkpointDigest("1234"),null);
});
test("suspending a site updates the receipt warning without disclosing another code",()=>{
  const receipt={id,version,site_name:"Est",site_active:true,code:"synthetic"};
  const point={id,version,site_name:"Est",site_active:false,active:true};
  const suspended=reconcileCheckpointReceipt(receipt,[point]);
  assert.deepEqual(suspended,{...receipt,site_active:false});
  assert.deepEqual(reconcileCheckpointReceipt(suspended,[{...point,site_active:true}]),receipt);
  assert.deepEqual(reconcileCheckpointReceipt(suspended,[{...point,active:false}]),{outdated:true});
});
test("checkpoint creation and lifecycle restrict input",()=>{
  assert.deepEqual(parseCheckpoint({siteId:id,label:" Porte principale "}),{siteId:id,label:"Porte principale"});
  assert.equal(parseCheckpoint({siteId:"fake",label:"Entrée"}),null);
  assert.equal(parseCheckpoint({siteId:id,label:"Ab\ncd"}),null);
  const toggle={id,active:false,version,siteActive:true};
  assert.deepEqual(parseCheckpointToggle(toggle),toggle);
  assert.equal(parseCheckpointToggle({...toggle,active:"false"}),null);
});
test("a visit requires a valid random code",()=>{
  const code=issueCheckpointCode();
  assert.equal(parseVisit({code})?.digest,checkpointDigest(code));
  assert.equal(parseVisit({code:"EXAMPLE"}),null);
});

test("rotation requires explicit action with a valid checkpoint UUID",()=>{
  const id="123e4567-e89b-42d3-a456-426614174000";
  const rotation={id,action:"rotate",version,siteActive:false};
  assert.deepEqual(parseCheckpointRotation(rotation),{id,version,siteActive:false});
  assert.equal(parseCheckpointRotation({...rotation,action:"delete"}),null);
  assert.equal(parseCheckpointRotation({...rotation,id:"other-tenant"}),null);
});

test("one explicit action requires an exact checkpoint version",()=>{
  for(const [parse,fields] of [[parseCheckpointRotation,{action:"rotate"}],[parseCheckpointToggle,{active:true}]]){
    assert.equal(parse({id,siteActive:true,...fields}),null);
    assert.equal(parse({id:[id],version,siteActive:true,...fields}),null);
    assert.equal(parse({id,version,siteActive:true,active:false,action:"rotate"}),null);
    for(const siteActive of [undefined,null,0,1,"true","false",["false"]]){
      assert.equal(parse({id,version,siteActive,...fields}),null);
    }
    for(const invalid of [null,[version],version.slice(0,23)+"Z",version.replace("Z","+00:00"),
      "2027-02-29T00:00:00.000000Z","2027-01-01T24:00:00.000000Z",version+" "]){
      assert.equal(parse({id,version:invalid,siteActive:true,...fields}),null);
    }
    for(const exact of [version,"2027-01-01T23:59:59.123457Z","2028-02-29T00:00:00.000000Z"]){
      for(const siteActive of [true,false]){
        const result=parse({id,version:exact,siteActive,...fields});
        assert.equal(result.version,exact);
        assert.equal(result.siteActive,siteActive);
      }
    }
  }
});
