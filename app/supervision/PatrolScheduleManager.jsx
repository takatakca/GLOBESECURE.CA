"use client";
import {useEffect,useRef,useState} from "react";
import {formatMontrealTime as format,resolveMontrealTime} from "../../lib/montreal-clock.mjs";
import {refreshAfterPatrol,requestPatrolCreation} from "../../lib/patrol-create.mjs";
import MontrealMinuteField from "./MontrealMinuteField";
const labels={upcoming:"À venir",due:"À effectuer",overdue:"EN RETARD",completed:"Passage confirmé",cancelled:"Annulée",suspended:"Suspendue",reschedule:"À replanifier"};
export default function PatrolScheduleManager(){
  const [plans,setPlans]=useState([]);
  const [assignments,setAssignments]=useState([]);
  const [checkpoints,setCheckpoints]=useState([]);
  const [assignment,setAssignment]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [feedback,setFeedback]=useState("");
  const [reviewRequired,setReviewRequired]=useState(false);
  const operation=useRef(null);
  const generation=useRef(0);
  useEffect(()=>()=>{operation.current?.abort();generation.current++;},[]);
  async function refresh(signal){
    const read=generation.current;
    const options={signal,cache:"no-store",credentials:"same-origin",mode:"same-origin",redirect:"error"};
    const [sp,sa,sc]=await Promise.all([
      fetch("/api/supervision/patrol/schedule",options),
      fetch("/api/supervision/assignments",options),
      fetch("/api/supervision/patrol",options)
    ]);
    const [p,a,c]=await Promise.all([sp.json(),sa.json(),sc.json()]);
    if(signal?.aborted||read!==generation.current)return;
    if(!sp.ok||!sa.ok||!sc.ok||!Array.isArray(p?.plans)||!Array.isArray(a?.assignments)||!Array.isArray(c?.checkpoints)){
      throw Error("Planification indisponible.");
    }
    const choices=a.assignments.filter(x=>x.status==="scheduled"&&new Date(x.ends_at)>new Date()&&x.site_id);
    const points=c.checkpoints.filter(x=>x.active);
    setPlans(p.plans);
    setAssignments(choices);
    setCheckpoints(points);
  }
  useEffect(()=>{
    let live=true;
    const read=generation.current;
    Promise.all([
      fetch("/api/supervision/patrol/schedule",{cache:"no-store"}),
      fetch("/api/supervision/assignments",{cache:"no-store"}),
      fetch("/api/supervision/patrol",{cache:"no-store"})
    ]).then(async ([sp,sa,sc])=>{
      const [p,a,c]=await Promise.all([sp.json(),sa.json(),sc.json()]);
      if(!sp.ok||!sa.ok||!sc.ok)throw Error(p.error||a.error||c.error||"Planification indisponible.");
      if(live&&read===generation.current){
        setPlans(p.plans||[]);
        setAssignments((a.assignments||[]).filter(x=>x.status==="scheduled"&&new Date(x.ends_at)>new Date()&&x.site_id));
        setCheckpoints((c.checkpoints||[]).filter(x=>x.active));
      }
    }).catch(err=>{if(live&&read===generation.current)setError(err.message);})
      .finally(()=>{if(live&&read===generation.current)setLoading(false);});
    return ()=>{live=false;};
  },[]);
  // Live flags update while this browser tab is visible; this sends no external alert.
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(document.hidden||operation.current||reviewRequired)return;
      const read=generation.current;
      refresh().catch(()=>{if(read===generation.current)setError("Actualisation indisponible.");});
    },60000);
    return ()=>window.clearInterval(timer);
  },[reviewRequired]);
  async function reload(){
    if(busy||operation.current)return;
    const controller=new AbortController();
    operation.current=controller;
    generation.current++;
    setBusy(true);
    try{
      const result=await refreshAfterPatrol(refresh,controller.signal);
      if(controller.signal.aborted)return;
      if(result.kind!=="refreshed"){
        setError("Actualisation indisponible. Vérifiez les états avant de réessayer.");
        return;
      }
      setError("");
      setFeedback(reviewRequired?"États actualisés. Vérifiez les passages affichés avant tout nouvel envoi.":"États des contrôles actualisés.");
      setReviewRequired(false);
    }finally{
      operation.current=null;
      if(!controller.signal.aborted){setLoading(false);setBusy(false);}
    }
  }
  async function create(event){
    event.preventDefault();
    if(busy||operation.current||reviewRequired||loading)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    setError("");setFeedback("");
    const data=Object.fromEntries(new FormData(form).entries());
    const dueAt=resolveMontrealTime(data.dueAt,data.dueAtOccurrence);
    if(!dueAt){setError("Choisissez une heure de Montréal valide et précisez l’occurrence si nécessaire.");return;}
    if(!current||current.id!==data.assignmentId||
      !(Date.parse(dueAt)>=Date.parse(current.starts_at)&&Date.parse(dueAt)<Date.parse(current.ends_at))){
      setError("Le passage doit avoir lieu à partir du début du quart et avant sa fin.");return;
    }
    delete data.dueAtOccurrence;
    data.dueAt=dueAt;data.graceMinutes=Number(data.graceMinutes);
    if(!eligible.some(point=>point.id===data.checkpointId)){
      setError("Actualisez les états et choisissez un point de ce site.");return;
    }
    const controller=new AbortController();
    operation.current=controller;
    generation.current++;
    setBusy(true);
    try{
      const result=await requestPatrolCreation(data,controller.signal);
      if(controller.signal.aborted)return;
      if(result.kind==="invalid"){
        setError("Vérifiez le quart, l’échéance et la tolérance du passage.");
        return;
      }
      if(result.kind!=="saved"){
        setReviewRequired(true);
        setPlans([]);
        if(result.kind==="denied"){setAssignment("");setAssignments([]);setCheckpoints([]);}
        setError(result.kind==="conflict"?"Un passage existe déjà pour ce point et ce quart. Actualisez les états."
          :result.kind==="denied"?"Accès, point ou quart indisponible. Actualisez les états."
          :"Création non confirmée. Le passage a pu être enregistré. Actualisez les états et vérifiez la liste avant tout nouvel envoi.");
        return;
      }
      setAssignment("");
      setPlans([]);
      setFeedback("Passage de ronde planifié pour le "+format(data.dueAt)+".");
      const read=await refreshAfterPatrol(refresh,controller.signal);
      if(!controller.signal.aborted&&read.kind!=="refreshed"){
        setReviewRequired(true);
        setError("Création confirmée. La liste est indisponible. Actualisez les états sans renvoyer la demande.");
      }
    }finally{
      operation.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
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
  const reschedule=plans.filter(x=>x.display_status==="reschedule").length;
  return <section className="assignment-panel" aria-label="Planification et suivi des rondes">
    <span className="section-kicker">PLANIFICATION / CONTRÔLES</span><h2>Rondes prévues et passages manquants</h2>
    <p className="muted">Choisissez une affectation, un point de contrôle du même site et l'échéance prévue. Un point peut être exigé une seule fois par affectation. Les passages en retard sont calculés à chaque consultation, sans prétendre qu'une alerte externe a été envoyée.</p>
    {!reviewRequired&&!busy&&<p role="status"><strong>{pending} contrôle{pending!==1?"s":""} en retard</strong>
      {reschedule>0&&<strong> et {reschedule} contrôle{reschedule!==1?"s":""} à replanifier</strong>}
      {" "}parmi les {plans.length} planification{plans.length!==1?"s":""} actuellement affichée{plans.length!==1?"s":""}.</p>}
    <form key={assignment||"none"} className="assignment-form" onSubmit={create}>
      <label>Affectation *<select name="assignmentId" required disabled={busy} value={assignment} onChange={e=>setAssignment(e.target.value)}><option value="">Choisir le quart</option>{assignments.map(item=><option key={item.id} value={item.id}>{item.title} · {item.agent_sub} · {format(item.starts_at)}</option>)}</select></label>
      <label>Point du site *<select name="checkpointId" key={assignment} required disabled={busy} defaultValue=""><option value="">Choisir le point</option>{eligible.map(item=><option value={item.id} key={item.id}>{item.label} · {item.site_name}</option>)}</select></label>
      {current&&<p className="muted">Quart à Montréal du {format(current.starts_at)} au {format(current.ends_at)}. La fin du quart est exclue.</p>}
      <MontrealMinuteField name="dueAt" label="Passage prévu" disabled={busy}/>
      <label>Tolérance après échéance (min)<input name="graceMinutes" type="number" min="5" max="120" step="1" defaultValue="15" required disabled={busy} /></label>
      <button type="submit" className="button button-primary" disabled={loading||busy||reviewRequired||!eligible.length}>{busy?"Traitement…":"Programmer le contrôle ↗"}</button>
      <button type="button" className="button button-outline" disabled={busy} onClick={reload}>Actualiser les états</button>
      <a className="button button-outline" href="/api/supervision/patrol/schedule?format=csv">Exporter les contrôles (CSV)</a>
    </form>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {feedback&&<p role="status" className="shift-message">{feedback}</p>}
    <div className="assignment-list">
      {plans.map(p=><article key={p.id}>
        <span className="section-kicker">{labels[p.display_status]||"À vérifier"}</span>
        <h3>{p.checkpoint_label}</h3>
        <p>Site : {p.site_name}{p.assignment_matches!==false&&p.agent_sub&&<> · Agent : {p.agent_sub}</>}</p>
        <p>Affectation : {p.assignment_title}</p>
        {p.assignment_matches===false&&<p>Le site du point de contrôle ou l’heure prévue ne correspond plus à l’affectation. Aucun agent ni passage n’est associé à ce contrôle.</p>}
        <p>Échéance : {format(p.due_at)} · Tolérance : {p.grace_minutes} min</p>
        {p.assignment_matches!==false&&p.visit_at&&<p>Passage attesté : {format(p.visit_at)}</p>}
        {p.status==="scheduled"&&new Date(p.due_at)>new Date()&&<button type="button" className="button button-outline button-small" disabled={busy} onClick={()=>cancel(p.id)}>Annuler la planification</button>}
      </article>)}
      {!plans.length&&<p className="muted">{reviewRequired?"Actualisez les états pour vérifier la liste.":loading||busy?"Chargement des rondes…":"Aucune ronde planifiée actuellement."}</p>}
    </div>
  </section>;
}
