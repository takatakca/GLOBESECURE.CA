const timeZone="America/Toronto";
const partsFormatter=new Intl.DateTimeFormat("en-CA",{
  timeZone,year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",hourCycle:"h23",
});
const displayFormatter=new Intl.DateTimeFormat("fr-CA",{
  timeZone,year:"numeric",month:"short",day:"numeric",
  hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"longOffset",
});

export function formatMontrealTime(instant){
  const time=typeof instant==="string"?Date.parse(instant):NaN;
  return Number.isFinite(time)?displayFormatter.format(time):"Heure indisponible";
}

// Validate the written calendar fields before any offset is applied.
// Date.parse alone accepts some impossible dates and rolls 24:00 forward.
export function validCalendarMinute(value){
  if(typeof value!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)||value.startsWith("0000-"))return false;
  const time=Date.parse(value+"Z");
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,16)===value;
}

export function montrealMinute(instant){
  const parts=Object.fromEntries(partsFormatter.formatToParts(instant).map(({type,value})=>[type,value]));
  return parts.year.padStart(4,"0")+"-"+parts.month+"-"+parts.day+"T"+parts.hour+":"+parts.minute;
}

export function montrealInstants(value){
  if(!validCalendarMinute(value))return [];
  // Use UTC as a neutral coordinate for the entered fields. Sample both sides
  // of a possible Montréal clock change, then round-trip every candidate.
  const nominal=Date.parse(value+"Z");
  const matches=new Set();
  for(const sample of [nominal-86400000,nominal+86400000]){
    const offset=Date.parse(montrealMinute(sample)+"Z")-sample;
    const candidate=nominal-offset;
    if(Number.isFinite(candidate)&&montrealMinute(candidate)===value){
      matches.add(new Date(candidate).toISOString());
    }
  }
  return [...matches].sort();
}

export function resolveMontrealTime(value,occurrence=""){
  const matches=montrealInstants(value);
  if(matches.length===1&&occurrence==="")return matches[0];
  return matches.length===2&&matches.includes(occurrence)?occurrence:null;
}
