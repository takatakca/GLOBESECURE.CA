"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {matchesPatrolReport,patrolHours,patrolReportPath} from "../../lib/patrol-period.mjs";
const labels={upcoming:"À venir",due:"À effectuer",overdue:"EN RETARD",completed:"Passage confirmé",cancelled:"Annulée",suspended:"Suspendue"};
const format=value=>new Date(value).toLocaleString("fr-CA",{dateStyle:"medium",timeStyle:"short"});
const reportTime=value=>new Date(value).toLocaleString("fr-CA",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Toronto"});
const hourLabel=new Intl.DateTimeFormat("fr-CA",{
  timeZone:"America/Toronto",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"shortOffset"
});
function HourFilter({period,busy,apply}){
  const day=period.start;
  const hours=useMemo(()=>patrolHours(day),[day]);
  function filter(event){
    event.preventDefault();
    const hour=event.currentTarget.elements.hour.value;
    const next={start:day,end:day,...(hour?{hour}:{})};
    if(!busy&&patrolReportPath(next))apply(next);
  }
  return <form className="assignment-form" onSubmit={filter} aria-label="Heure du rapport de rondes">
    <label>Tranche du {day} à Montréal
      <select name="hour" defaultValue={period.hour??""}>
        <option value="">Journée entière</option>
        {hours.map(hour=><option key={hour} value={hour}>Une heure à partir de {hourLabel.format(new Date(hour))}</option>)}
      </select>
    </label>
    <button className="button button-outline" disabled={busy} type="submit">Appliquer la tranche</button>
  </form>;
}
export default function PatrolScheduleManager(){
  const [plans,setPlans]=useState([]);
  const [assignments,setAssignments]=useState([]);
  const [checkpoints,setCheckpoints]=useState([]);
  const [assignment,setAssignment]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [feedback,setFeedback]=useState("");
  const [period,setPeriod]=useState(null);
  const [reportError,setReportError]=useState("");
  const [choiceError,setChoiceError]=useState("");
  const request=useRef(null);
  const refresh=useCallback(async()=>{
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    const options={cache:"no-store",signal:controller.signal};
    setLoading(true);
    // The checkpoint list has its own 200-row limit. Its failure must not
    // discard a valid report, or vice versa.
    async function choices(){
      const [sa,sc]=await Promise.all([
        fetch("/api/supervision/assignments",options),
        fetch("/api/supervision/patrol",options)
      ]);
      const [a,c]=await Promise.all([sa.json(),sc.json()]);
      if(controller.signal.aborted)return;
      if(!sa.ok||!sc.ok)throw Error(a.error||c.error||"Planification indisponible.");
      setAssignments(a.assignments.filter(x=>x.status==="scheduled"&&new Date(x.ends_at)>new Date()&&x.site_id));
      setCheckpoints(c.checkpoints.filter(x=>x.active));
      setChoiceError("");
    }
    async function report(){
      const path=patrolReportPath(period);
      if(!path)throw Error("Période du rapport invalide.");
      const sp=await fetch(path,options);
      const p=await sp.json();
      if(controller.signal.aborted)return;
      if(!sp.ok||!Array.isArray(p.plans))throw Error(p.error||"Rapport indisponible.");
      if(!matchesPatrolReport(p,period)){
        throw Error("La période reçue ne correspond pas à la demande.");
      }
      setPlans(p.plans);
      setReportError("");
    }
    await Promise.all([
      choices().catch(err=>{
        if(controller.signal.aborted)return;
        setAssignments([]);setCheckpoints([]);setAssignment("");
        setChoiceError(err.message);
      }),
      report().catch(err=>{
        if(controller.signal.aborted)return;
        setPlans([]);
        setReportError(err.message);
      }).finally(()=>{if(!controller.signal.aborted)setLoading(false);})
    ]);
    if(request.current===controller)request.current=null;
  },[period]);
  useEffect(()=>{
    refresh();
    const timer=window.setInterval(()=>{
      if(!document.hidden&&!request.current)refresh();
    },60000);
    return ()=>{window.clearInterval(timer);request.current?.abort();};
  },[refresh]);
  function selectPeriod(next){
    setFeedback("");
    setError("");
    if(!next&&!period){refresh();return;}
    request.current?.abort();
    setLoading(true);setPlans([]);setReportError("");
    setPeriod(next);
  }
  function filter(event){
    event.preventDefault();
    const {start,end}=event.currentTarget.elements;
    const next={start:start.value,end:end.value};
    if(!patrolReportPath(next)){
      end.setCustomValidity("Indiquez deux dates valides, dans l’ordre chronologique.");
      end.reportValidity();
      end.setCustomValidity("");
      return;
    }
    selectPeriod(next);
  }
  async function create(event){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    setBusy(true);setError("");setFeedback("");
    const data=Object.fromEntries(new FormData(form).entries());
    const at=new Date(data.dueAt);
    if(!Number.isFinite(at.getTime())){setError("Date ou heure invalide.");setBusy(false);return;}
    data.dueAt=at.toISOString();data.graceMinutes=Number(data.graceMinutes);
    try{
      const r=await fetch("/api/supervision/patrol/schedule",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const json=await r.json();
      if(!r.ok)throw Error(json.error||"Création impossible.");
      form.reset();setAssignment("");await refresh();
      setFeedback("Passage de ronde planifié et audité.");
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  async function cancel(id){
    if(busy||!window.confirm("Annuler ce passage de ronde futur ?"))return;
    setBusy(true);setError("");setFeedback("");
    try{
      const r=await fetch("/api/supervision/patrol/schedule",{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:"cancel"})});
      const json=await r.json();
      if(!r.ok)throw Error(json.error||"Annulation impossible.");
      await refresh();setFeedback("Planification annulée; journal conservé.");
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  const current=assignments.find(x=>x.id===assignment);
  const eligible=current?checkpoints.filter(x=>x.site_id===current.site_id):[];
  const pending=plans.filter(x=>x.display_status==="overdue").length;
  return <section className="assignment-panel" aria-label="Planification et suivi des rondes">
    <span className="section-kicker">PLANIFICATION / CONTRÔLES</span><h2>Rondes prévues et passages manquants</h2>
    <p className="muted">Choisissez une affectation, un point de contrôle du même site et l'échéance prévue. Un point peut être exigé une seule fois par affectation. Les passages en retard sont calculés à chaque consultation, sans prétendre qu'une alerte externe a été envoyée.</p>
    {choiceError&&<p role="alert" className="form-error">Création indisponible. {choiceError}</p>}
    <form key={assignment||"none"} className="assignment-form" onSubmit={create}>
      <label>Affectation *<select name="assignmentId" required value={assignment} onChange={e=>setAssignment(e.target.value)}><option value="">Choisir le quart</option>{assignments.map(item=><option key={item.id} value={item.id}>{item.title} · {item.agent_sub} · {format(item.starts_at)}</option>)}</select></label>
      <label>Point du site *<select name="checkpointId" key={assignment} required defaultValue=""><option value="">Choisir le point</option>{eligible.map(item=><option value={item.id} key={item.id}>{item.label} · {item.site_name}</option>)}</select></label>
      <label>Passage prévu (heure locale) *<input type="datetime-local" name="dueAt" required /></label>
      <label>Tolérance après échéance (min)<input name="graceMinutes" type="number" min="5" max="120" step="1" defaultValue="15" required /></label>
      <button type="submit" className="button button-primary" disabled={busy||!eligible.length}>{busy?"Enregistrement…":"Programmer le contrôle ↗"}</button>
      <button type="button" className="button button-outline" disabled={busy||loading} onClick={refresh}>Actualiser les états</button>
    </form>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {feedback&&<p role="status" className="shift-message">{feedback}</p>}
    <h3>Rapport par date prévue</h3>
    <p className="muted">Les deux dates sont incluses, à l’heure de Montréal. Les affectations terminées depuis plus de sept jours sont exclues. Le rapport et le CSV sont limités à 200 contrôles. Appliquez deux dates identiques pour choisir une heure.</p>
    <form className="assignment-form" onSubmit={filter} aria-label="Période du rapport de rondes">
      <label>Du<input type="date" name="start" required /></label>
      <label>Au<input type="date" name="end" required /></label>
      <button className="button button-primary" disabled={busy} type="submit">Appliquer les dates</button>
      <button className="button button-outline" type="button" disabled={busy}
        onClick={event=>{event.currentTarget.form.reset();selectPeriod(null);}}>Toutes les dates disponibles</button>
    </form>
    {period && period.start===period.end && <HourFilter key={period.hour??period.start}
      period={period} busy={busy} apply={selectPeriod} />}
    <p role="status">{period?.hour?`Le ${period.start}, une heure à partir de ${hourLabel.format(new Date(period.hour))}.`
      :period?`Période demandée du ${period.start} au ${period.end}.`:"Toutes les dates disponibles."}
      {loading&&" Chargement du rapport…"}</p>
    {reportError&&<p role="alert" className="form-error">{reportError}</p>}
    {!loading&&!reportError&&<p role="status"><strong>{pending} contrôle{pending!==1?"s":""} en retard</strong> parmi les {plans.length} planification{plans.length!==1?"s":""} affichée{plans.length!==1?"s":""}.</p>}
    {!loading&&!reportError&&<a className="button button-outline" href={patrolReportPath(period,"csv")}>Exporter le rapport affiché (CSV)</a>}
    <div className="assignment-list">
      {plans.map(p=><article key={p.id}>
        <span className="section-kicker">{labels[p.display_status]||"À vérifier"}</span>
        <h3>{p.checkpoint_label}</h3>
        <p>Site : {p.site_name} · Agent : {p.agent_sub}</p>
        <p>Affectation : {p.assignment_title}</p>
        <p>Échéance du {reportTime(p.due_at)} · Tolérance de {p.grace_minutes} min</p>
        {p.visit_at&&<p>Passage attesté le {reportTime(p.visit_at)}</p>}
        {p.status==="scheduled"&&new Date(p.due_at)>new Date()&&<button type="button" className="button button-outline button-small" disabled={busy} onClick={()=>cancel(p.id)}>Annuler la planification</button>}
      </article>)}
      {!plans.length&&!loading&&!reportError&&<p className="muted">Aucune ronde sur les dates demandées.</p>}
    </div>
  </section>;
}
