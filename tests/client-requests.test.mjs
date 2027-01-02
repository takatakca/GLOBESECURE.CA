import test from "node:test";
import assert from "node:assert/strict";
import {validateClientRequest,validateRequestDecision} from "../lib/client-requests.mjs";
import {serviceRequestId} from "../lib/service-request-id.mjs";
const good={service:"chantiers",title:"Protection du chantier",description:"Besoin de surveillance pendant un chantier de plusieurs jours.",consent:true};
test("validates consented client requests without browser-controlled tenancy",()=>{
  assert.deepEqual(validateClientRequest({...good,tenantId:"other-tenant"}),{
    service:good.service,title:good.title,description:good.description
  });
  assert.equal(validateClientRequest({...good,consent:false}),null);
  assert.equal(validateClientRequest({...good,service:"not-a-real-service"}),null);
  assert.equal(validateClientRequest({...good,description:"trop bref"}),null);
});
test("accepts only valid explicit supervisor workflow transitions",()=>{
  const id="123e4567-e89b-42d3-a456-426614174000";
  assert.equal(validateRequestDecision({id,action:"acknowledge"})?.from,"submitted");
  assert.equal(validateRequestDecision({id,action:"close"})?.status,"closed");
  assert.equal(validateRequestDecision({id,action:"delete"}),null);
  assert.equal(validateRequestDecision({id:"../other",action:"close"}),null);
  assert.equal(validateRequestDecision({id,action:"close",note:"x".repeat(501)}),null);
});

test("a supplied request key must be a v4 UUID and is scoped to its author and tenant",()=>{
  const key="6b21c72a-3ae7-4b22-847b-af5d4c7505cc";
  const row=validateClientRequest({...good,attemptId:key.toUpperCase(),author_sub:"other",id:key});
  assert.deepEqual(row,{service:good.service,title:good.title,description:good.description,attemptId:key});
  for(const invalid of [null,undefined,"",false,[key],key.replace("-4b22","-1b22"),key+"x"]){
    assert.equal(validateClientRequest({...good,attemptId:invalid}),null);
  }
  const author={tenant:"a:b",sub:"c"};
  const id=serviceRequestId(author,key);
  assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(id,serviceRequestId(author,key.toUpperCase()));
  assert.notEqual(id,serviceRequestId({tenant:"a",sub:"b:c"},key));
  assert.notEqual(id,serviceRequestId({...author,sub:"d"},key));
  assert.notEqual(id,serviceRequestId({...author,tenant:"b"},key));
  assert.notEqual(id,serviceRequestId(author,key.replace("6b21","6b22")));
});
