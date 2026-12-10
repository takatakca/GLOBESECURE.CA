// Smoke SMTP de bout en bout : démarre le serveur standalone compilé avec un relais SMTP local jetable,
// soumet les deux formulaires publics et exige que le relais reçoive chaque message. Usage : node scripts/smoke-smtp.mjs <dossier standalone>
import net from "node:net"; import { spawn } from "node:child_process";
const origin=process.env.CANONICAL_ORIGIN||"https://globesecure.ca"; // même origine que le build (contrôle anti-CSRF)
const got={rcpt:[],data:""};
const srv=net.createServer(s=>{let d=false,b="";s.write("220 t\r\n");s.on("data",c=>{b+=c;let i;while((i=b.indexOf("\r\n"))>=0){const l=b.slice(0,i);b=b.slice(i+2);if(d){if(l==="."){d=false;s.write("250 ok\r\n")}else got.data+=l+"\n";continue}const v=l.slice(0,4).toUpperCase();if(v==="EHLO")s.write("250-t\r\n250 8BITMIME\r\n");else if(v==="RCPT"){got.rcpt.push(l);s.write("250 ok\r\n")}else if(v==="DATA"){d=true;s.write("354 go\r\n")}else if(v==="QUIT")s.end("221 bye\r\n");else s.write("250 ok\r\n")}})});
await new Promise(r=>srv.listen(0,"127.0.0.1",r));
const env={...process.env,GLOBESECURE_TRUST_PROXY_HEADERS:"false",PORT:"3088",HOSTNAME:"127.0.0.1",NODE_ENV:"production",SMTP_HOST:"127.0.0.1",SMTP_PORT:String(srv.address().port),SMTP_TLS_MODE:"none",CONTACT_FROM_EMAIL:"noreply@globesecure.ca",CONTACT_TO_EMAIL:"bureau@globesecure.ca",CAREERS_TO_EMAIL:"rh@globesecure.ca",PRIVACY_POLICY_APPROVED:"true",NEXT_PUBLIC_SITE_URL:origin};
const app=spawn("node",["server.js"],{cwd:process.argv[2],env,stdio:"ignore"});
const base="http://127.0.0.1:3088";
for(let i=0;i<40;i++){try{if((await fetch(base+"/api/health")).ok)break}catch{};await new Promise(r=>setTimeout(r,500))}
const h={"Content-Type":"application/json",Origin:origin};
const r1=await fetch(base+"/api/contact",{method:"POST",headers:h,body:JSON.stringify({name:"Marie Test",email:"marie@example.ca",organization:"Ex",phone:"",service:"evenementiel",message:"Besoin de surveillance pour un événement.",consent:true,website:""})});
const r2=await fetch(base+"/api/careers",{method:"POST",headers:h,body:JSON.stringify({name:"Jean Test",email:"jean@example.ca",city:"Montréal",interest:"agent",message:"Je souhaite rejoindre votre équipe d'agents.",consent:true,website:""})});
const page=await (await fetch(base+"/soumission")).text();
const health=await (await fetch(base+"/api/health")).json();
const pp=(await fetch(base+"/")).headers.get("permissions-policy");
console.log(JSON.stringify({contact:r1.status,careers:r2.status,rcpt:got.rcpt,formEnabledHint:!page.includes("disabled=\"\""),release:health.release,permissionsPolicy:pp}));
app.kill();srv.close();
const ok=r1.status===201&&r2.status===201&&got.rcpt.length===2&&/bureau@globesecure\.ca/.test(got.rcpt[0])&&/rh@globesecure\.ca/.test(got.rcpt[1])&&/camera=\(self\)/.test(pp||"");
if(!ok){console.error("SMTP smoke failed");process.exit(1)}
