// Smoke SMTP de bout en bout : démarre le serveur standalone compilé avec un relais SMTP local jetable,
// soumet les deux formulaires publics et exige que le relais reçoive chaque message. Usage : node scripts/smoke-smtp.mjs <dossier standalone>
import net from "node:net"; import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { assertQuoteAccess, quoteOriginCases } from "./check-quote-access.mjs";
import { assertCareerAccess } from "./check-career-access.mjs";
import { messageLimits } from "../lib/message-length.mjs";
import { fieldLimits } from "../lib/intake-fields.mjs";

function assertContactFields(body, path, endpoint) {
  const expected = [
    ["name", "text", "name", true], ["email", "email", "email", true],
    ...(endpoint === "/api/contact"
      ? [["organization", "text", "organization", false], ["phone", "tel", "tel", false]]
      : [["city", "text", "address-level2", false]])
  ];
  const controls = body.match(/<(?:input|select|textarea|button)\b[^>]*>/gi) || [];
  const inputs = controls.filter(tag => /^<input\b/i.test(tag));
  const order = [];
  const next = /\senterkeyhint\s*=\s*["']next["']/i;
  for (const tag of controls) {
    const name = tag.match(/\sname="([^"]+)"/i)?.[1];
    const tabIndex = tag.match(/\stabindex="([^"]+)"/i)?.[1];
    if (name === "website") {
      assert.equal(tabIndex, "-1", path + " honeypot outside tab order");
    } else {
      assert.equal(tabIndex ?? "0", "0", path + " natural tab order");
      order.push(/^<button\b/i.test(tag) ? "submit" : name);
    }
    if (expected.some(([field]) => field === name)) assert.match(tag, next, path + " next hint for " + name);
    else assert.doesNotMatch(tag, next, path + " unexpected next hint on " + (name ?? "submit"));
  }
  const choice = endpoint === "/api/contact" ? "service" : "interest";
  assert.deepEqual(order, [...expected.map(([name]) => name), choice, "message", "consent", "submit"],
    path + " intake tab order");
  const ids = Array.from(body.matchAll(/\sid="([^"]+)"/gi), match => match[1]);
  const warnings = Array.from(body.matchAll(/<span\b(?=[^>]*\srole="status")(?=[^>]*\saria-atomic="true")[^>]*\sid="([^"]+)"[^>]*><\/span>/gi),
    match => match[1]);
  for (const [name, type, autocomplete, required] of expected) {
    const matches = inputs.filter(tag => tag.match(/\sname="([^"]+)"/i)?.[1] === name);
    assert.equal(matches.length, 1, path + " " + name);
    const [input] = matches;
    assert.doesNotMatch(input, /\s(?:maxlength|value)\s*=/i, path + " blank, unclipped " + name);
    assert.equal(input.match(/\sdata-field-limit="(\d+)"/i)?.[1], String(fieldLimits[name]));
    assert.equal(input.match(/\stype="([^"]+)"/i)?.[1], type);
    assert.equal(input.match(/\sautocomplete="([^"]+)"/i)?.[1], autocomplete);
    assert.equal(/\srequired(?=\s|=|>)/i.test(input), required);
    const id = input.match(/\sid="([^"]+)"/i)?.[1];
    assert.ok(id);
    assert.equal(input.match(/\saria-labelledby="([^"]+)"/i)?.[1], id + "-label");
    assert.equal(input.match(/\saria-describedby="([^"]+)"/i)?.[1], id + "-warning");
    for (const key of [id, id + "-label", id + "-warning"]) assert.equal(ids.filter(item => item === key).length, 1);
    assert.ok(warnings.includes(id + "-warning"));
  }
}

function assertMessageField(body, path, endpoint) {
  const { min, max } = endpoint === "/api/contact" ? messageLimits.contact : messageLimits.careers;
  const fields = Array.from(body.matchAll(/(<textarea\b[^>]*>)([\s\S]*?)<\/textarea>/gi));
  assert.equal(fields.length, 1, path + " message control count");
  const [, field, initial] = fields[0];
  assert.equal(initial, "", path + " message must start blank");
  assert.match(field, /\sname="message"/i);
  assert.match(field, /\srequired(?=\s|=|>)/i);
  assert.equal(field.match(/\sminlength="(\d+)"/i)?.[1], String(min));
  assert.doesNotMatch(field, /\smaxlength\s*=/i, path + " must not clip pasted text");
  assert.equal(field.match(/\sdata-message-max="(\d+)"/i)?.[1], String(max));
  const id = field.match(/\sid="([^"]+)"/i)?.[1];
  assert.ok(id, path + " message id");
  const labels = Array.from(body.matchAll(/<label\b[^>]*\sfor="([^"]+)"/gi), match => match[1]);
  assert.equal(labels.filter(target => target === id).length, 1, path + " message label");
  const descriptions = field.match(/\saria-describedby="([^"]+)"/i)?.[1].split(/\s+/);
  assert.deepEqual(descriptions, [id + "-limits", id + "-progress"], path + " message guidance");
  const ids = Array.from(body.matchAll(/\sid="([^"]+)"/gi), match => match[1]);
  for (const key of [id, ...descriptions]) assert.equal(ids.filter(target => target === key).length, 1);
  assert.match(body, /<span\b(?![^>]*\sid=)(?=[^>]*\srole="status")(?=[^>]*\saria-atomic="true")[^>]*><\/span>/i,
    path + " message status must start empty");
}

function assertInitialForm(html, path, endpoint) {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const form = markup.match(/<form\b([^>]*)>([\s\S]*?)<\/form>/i);
  assert.ok(form, path + " missing server-rendered form");
  const [, attributes, body] = form;
  assert.match(attributes, /\smethod\s*=\s*["']post["']/i, path + " must use POST");
  assert.equal(attributes.match(/\saction\s*=\s*["']([^"']*)["']/i)?.[1], endpoint, path + " form action");
  assert.match(body, /<[^>]+\srole\s*=\s*["']status["']/i, path + " missing status message");
  const fieldset = body.match(/<fieldset\b([^>]*)>([\s\S]*?)<\/fieldset>/i);
  assert.ok(fieldset, path + " missing fieldset");
  assert.match(fieldset[1], /\sdisabled(?=\s|=|$)/i, path + " fieldset must be disabled before hydration");
  const controls = /<(?:input|select|textarea|button)\b/i;
  assert.match(fieldset[2], controls, path + " empty fieldset");
  assertContactFields(fieldset[2], path, endpoint);
  assertMessageField(fieldset[2], path, endpoint);
  assert.doesNotMatch(body.replace(fieldset[0], ""), controls, path + " control outside disabled fieldset");
  // Controls in the first legend are exempt from the fieldset's disabled state.
  const legend = fieldset[2].match(/<legend\b[^>]*>([\s\S]*?)<\/legend>/i);
  if (legend) assert.doesNotMatch(legend[1], controls, path + " control inside legend");
}

const origin=process.env.CANONICAL_ORIGIN||"https://globesecure.ca"; // même origine que le build (contrôle anti-CSRF)
const got={rcpt:[],data:""};
const srv=net.createServer(s=>{let d=false,b="";s.write("220 t\r\n");s.on("data",c=>{b+=c;let i;while((i=b.indexOf("\r\n"))>=0){const l=b.slice(0,i);b=b.slice(i+2);if(d){if(l==="."){d=false;s.write("250 ok\r\n")}else got.data+=l+"\n";continue}const v=l.slice(0,4).toUpperCase();if(v==="EHLO")s.write("250-t\r\n250 8BITMIME\r\n");else if(v==="RCPT"){got.rcpt.push(l);s.write("250 ok\r\n")}else if(v==="DATA"){d=true;s.write("354 go\r\n")}else if(v==="QUIT")s.end("221 bye\r\n");else s.write("250 ok\r\n")}})});
await new Promise(r=>srv.listen(0,"127.0.0.1",r));
const env={...process.env,GLOBESECURE_TRUST_PROXY_HEADERS:"false",PORT:"3088",HOSTNAME:"127.0.0.1",NODE_ENV:"production",SMTP_HOST:"127.0.0.1",SMTP_PORT:String(srv.address().port),SMTP_TLS_MODE:"none",CONTACT_FROM_EMAIL:"noreply@globesecure.ca",CONTACT_TO_EMAIL:"bureau@globesecure.ca",CAREERS_TO_EMAIL:"rh@globesecure.ca",PRIVACY_POLICY_APPROVED:"true",NEXT_PUBLIC_SITE_URL:origin};
const app=spawn("node",["server.js"],{cwd:process.argv[2],env,stdio:"ignore"});
const base="http://127.0.0.1:3088";
try {
  for(let i=0;i<40;i++){try{if((await fetch(base+"/api/health")).ok)break}catch{};await new Promise(r=>setTimeout(r,500))}
  const h={"Content-Type":"application/json",Origin:origin};
  const r1=await fetch(base+"/api/contact",{method:"POST",headers:h,body:JSON.stringify({name:"Marie Test",email:"marie@example.ca",organization:"Ex",phone:"",service:"evenementiel",message:"Besoin de surveillance pour un événement.",consent:true,website:""})});
  const r2=await fetch(base+"/api/careers",{method:"POST",headers:h,body:JSON.stringify({name:"Jean Test",email:"jean@example.ca",city:"Montréal",interest:"agent",message:"Je souhaite rejoindre votre équipe d'agents.",consent:true,website:""})});
  const guardedForms=[];
  for (const [path, endpoint] of [["/soumission","/api/contact"],["/contact","/api/contact"],["/carrieres","/api/careers"]]) {
    const page=await fetch(base+path,{redirect:"error"});
    assert.equal(page.status,200,path);
    const html=await page.text();
    assertInitialForm(html,path,endpoint);
    if (endpoint === "/api/contact") assertQuoteAccess(html, path, "available");
    if (endpoint === "/api/careers") assertCareerAccess(html, path, "available");
    guardedForms.push(path);
  }
  // Read-only checks on the isolated server. Query parameters must never
  // prefill personal fields, set consent, or alter the submission URL.
  for (const [path, service] of quoteOriginCases) {
    const response = await fetch(base + path, { redirect: "error", signal: AbortSignal.timeout(8000) });
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assertInitialForm(html, path, "/api/contact");
    assertQuoteAccess(html, path, "available", service);
    assert.doesNotMatch(html, /<input\b[^>]*\svalue="IgnoredFixture"/i);
  }
  const careers = "/carrieres?interest=agent&consent=on&name=IgnoredFixture";
  const response = await fetch(base + careers, { redirect: "error", signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200, careers);
  const html = await response.text();
  assertInitialForm(html, careers, "/api/careers");
  assertCareerAccess(html, careers, "available");
  assert.doesNotMatch(html, /<input\b[^>]*\svalue="IgnoredFixture"/i);
  const health=await (await fetch(base+"/api/health")).json();
  const pp=(await fetch(base+"/")).headers.get("permissions-policy");
  console.log(JSON.stringify({contact:r1.status,careers:r2.status,rcpt:got.rcpt,guardedForms,release:health.release,permissionsPolicy:pp}));
  const ok=r1.status===201&&r2.status===201&&got.rcpt.length===2&&/bureau@globesecure\.ca/.test(got.rcpt[0])&&/rh@globesecure\.ca/.test(got.rcpt[1])&&/camera=\(self\)/.test(pp||"");
  if(!ok){console.error("SMTP smoke failed");process.exitCode=1}
} finally {
  app.kill();
  srv.close();
}
