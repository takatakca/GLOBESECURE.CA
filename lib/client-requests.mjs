import {validServiceDay} from "./service-day.mjs";

export const serviceLabels=Object.freeze({
  evenementiel:"Événementiel",sante:"Santé",entreprises:"Entreprise",chantiers:"Chantiers",
  commerces:"Commerces",alarmes:"Alarmes",autre:"Autre service"
});
const services=new Set(Object.keys(serviceLabels));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const attempt=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const requestId = value => typeof value === "string" && uuid.test(value);
export const requestAttempt = value => typeof value === "string" && attempt.test(value) ? value.toLowerCase() : null;
export const requestService = value => services.has(value);
export function parseServiceQueue(params){
  const seen=new Set();
  for(const key of params.keys()){
    if(!["after","status","timeline","service","day"].includes(key)||seen.has(key))return null;
    seen.add(key);
  }
  const after=params.get("after");
  const status=params.get("status");
  if(after!==null&&!requestId(after))return null;
  if(status!==null&&!["submitted","acknowledged","closed"].includes(status))return null;
  const timeline=params.get("timeline");
  if(timeline!==null&&timeline!=="1")return null;
  const service=params.get("service");
  if(service!==null&&!requestService(service))return null;
  const day=params.get("day");
  if(day!==null&&!validServiceDay(day))return null;
  return {after,status,...(timeline?{timeline:true}:{}),...(service?{service}:{}),...(day?{day}:{})};
}

// Only completed stages have a place in the history. An imported request
// can have a known status but no corresponding event timestamp.
export function serviceMilestones(item){
  function stage(label,value){
    const valid=typeof value==="string"&&Number.isFinite(Date.parse(value));
    return {label,at:valid?value:null};
  }
  const steps=[stage("Réception",item.created_at)];
  if(item.status==="acknowledged"||item.status==="closed"){
    steps.push(stage("Prise en charge",item.acknowledged_at));
  }
  if(item.status==="closed")steps.push(stage("Clôture",item.closed_at));
  return steps;
}

export const requestTextLimits = Object.freeze({
  title: Object.freeze({ min: 5, max: 140 }),
  description: Object.freeze({ min: 30, max: 3000 }),
});

// PostgreSQL char_length counts Unicode code points. Retain the existing
// HTML/JS upper bounds in UTF-16 units and never rewrite a pending draft.
export function requestTextIssue(field, raw) {
  if (!Object.hasOwn(requestTextLimits, field) || typeof raw !== "string") return "Vérifiez la saisie.";
  const { min, max } = requestTextLimits[field];
  const value = raw.trim();
  if (/[\u0000\p{Cs}]/u.test(value)) return "Retirez le caractère incompatible ou saisissez à nouveau le texte.";
  if (value.length > max) return "Raccourcissez le texte pour respecter la limite de saisie.";
  const missing = min - Array.from(value).length;
  if (missing <= 0) return "";
  return (missing === 1 ? "Ajoutez un caractère." : "Ajoutez " + missing + " caractères.") +
    " Les espaces au début et à la fin ne comptent pas.";
}

export function validateClientRequest(input){
  if(!input || typeof input!=="object" || Array.isArray(input))return null;
  const service=typeof input.service==="string"?input.service:"";
  const title=typeof input.title==="string"?input.title.trim():"";
  const description=typeof input.description==="string"?input.description.trim():"";
  if(!requestService(service)||requestTextIssue("title",title)||requestTextIssue("description",description))return null;
  if(input.consent!==true)return null;
  if(!Object.hasOwn(input,"attemptId"))return {service,title,description};
  const attemptId=requestAttempt(input.attemptId);
  return attemptId?{service,title,description,attemptId}:null;
}
export function validateRequestDecision(input){
  if(!input || typeof input!=="object" || Array.isArray(input))return null;
  if(!requestId(input.id) || !["acknowledge","close"].includes(input.action))return null;
  const raw=Object.hasOwn(input,"note")?input.note:"";
  if(typeof raw!=="string"||/[\u0000\p{Cs}]/u.test(raw))return null;
  const note=raw.trim();
  if(note.length>500)return null;
  return {id:input.id,action:input.action,note,
    from:input.action==="acknowledge"?"submitted":"acknowledged",
    status:input.action==="acknowledge"?"acknowledged":"closed"};
}
