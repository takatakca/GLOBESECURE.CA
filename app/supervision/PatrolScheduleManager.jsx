"use client";
import PatrolPointPicker from "./PatrolPointPicker";
import PatrolAssignmentPicker,{usePatrolAssignments} from "./PatrolAssignmentPicker";
import {validCheckpointVersion} from "../../lib/checkpoint-version.mjs";
import {useEffect,useState} from "react";
const labels={upcoming:"À venir",due:"À effectuer",overdue:"EN RETARD",completed:"Passage confirmé",cancelled:"Annulée",suspended:"Suspendue"};
const format=value=>new Date(value).toLocaleString("fr-CA",{dateStyle:"medium",timeStyle:"short"});
export default function PatrolScheduleManager(){
  const [plans,setPlans]=useState([]);
  const [pickerRevision,setPickerRevision]=useState(0);
  const picker=usePatrolAssignments(pickerRevision);
  const current=picker.current;
  const assignment=current?.id??"";
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [reportError,setReportError]=useState("");
  const [feedback,setFeedback]=useState("");
  async function refresh(){
    const sp=await fetch("/api/supervision/patrol/schedule",{cache:"no-store"});
    const p=await sp.json();
    setPlans(p.plans||[]);
    setReportError(sp.ok?"":p.error||"Planification indisponible.");
  }
  useEffect(()=>{
    let live=true;
    fetch("/api/supervision/patrol/schedule",{cache:"no-store"}).then(async sp=>{
      const p=await sp.json();
      if(live){
        setPlans(p.plans||[]);
        setReportError(sp.ok?"":p.error||"Planification indisponible.");
      }
    }).catch(err=>{if(live)setError(err.message);}).finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[]);
  // Live flags update while this browser tab is visible; this sends no external alert.
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(document.hidden)return;
      refresh().catch(err=>setError(err.message));
    },60000);
    return ()=>window.clearInterval(timer);
  },[]);
  async function create(event){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    setBusy(true);setError("");setFeedback("");
    const data=Object.fromEntries(new FormData(form).entries());
    // Read the version from the selected option itself so a page change
    // cannot pair a new checkpoint with a previously selected version.
    const option=form.elements.namedItem("checkpointId")?.selectedOptions?.[0];
    const version=option?.dataset.version;
    if(!current?.site_id||Date.parse(current.ends_at)<=Date.now()||!data.checkpointId||data.assignmentId!==current.id||
       option?.value!==data.checkpointId||!validCheckpointVersion(version)){
      setError("Sélectionnez le quart et un point actif de son site.");setBusy(false);return;
    }
    const at=new Date(data.dueAt);
    if(!Number.isFinite(at.getTime())){setError("Date ou heure invalide.");setBusy(false);return;}
    data.dueAt=at.toISOString();data.graceMinutes=Number(data.graceMinutes);
    data.expectedRevision=current.revision;
    data.expectedCheckpointVersion=version;
    try{
      const r=await fetch("/api/supervision/patrol/schedule",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const json=await r.json();
      if(r.status===409&&["STALE_ASSIGNMENT","STALE_CHECKPOINT"].includes(json?.code)){
        picker.select(null);
        setPickerRevision(n=>n+1);
        setError(json.code==="STALE_CHECKPOINT"
          ?"Le point de contrôle a changé. Relisez le quart et choisissez de nouveau le point avant de programmer la ronde."
          :"Le quart a changé. Vérifiez l’agent, le site et l’horaire avant de choisir de nouveau le point.");
        return;
      }
      if(!r.ok)throw Error(json.error||"Création impossible.");
      picker.select(null);setPickerRevision(n=>n+1);await refresh();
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
  const pending=plans.filter(x=>x.display_status==="overdue").length;
  return <section className="assignment-panel" aria-label="Planification et suivi des rondes">
    <span className="section-kicker">PLANIFICATION / CONTRÔLES</span><h2>Rondes prévues et passages manquants</h2>
    <p className="muted">Choisissez une affectation, un point de contrôle du même site et l'échéance prévue. Un point peut être exigé une seule fois par affectation. Les passages en retard sont calculés à chaque consultation, sans prétendre qu'une alerte externe a été envoyée.</p>
    {reportError?<p role="alert" className="form-error">{reportError}</p>:
      <p role="status"><strong>{pending} contrôle{pending!==1?"s":""} en retard</strong> parmi les {plans.length} planification{plans.length!==1?"s":""} actuellement affichée{plans.length!==1?"s":""}.</p>}
    <form className="assignment-form" onSubmit={create}>
      <PatrolAssignmentPicker picker={picker} busy={busy}/>
      <PatrolPointPicker key={assignment+"-"+current?.site_id+"-"+pickerRevision}
        siteId={current?.site_id} siteName={current?.site_name} revision={pickerRevision} busy={busy} />
      <label key={"time-"+picker.selectionKey}>Passage prévu (heure locale) *<input type="datetime-local" name="dueAt" required /></label>
      <label key={"grace-"+picker.selectionKey}>Tolérance après échéance (min)<input name="graceMinutes" type="number" min="5" max="120" step="1" defaultValue="15" required /></label>
      <button type="submit" className="button button-primary" disabled={busy||!current}>{busy?"Enregistrement…":"Programmer le contrôle ↗"}</button>
      <button type="button" className="button button-outline" disabled={busy} onClick={async()=>{setBusy(true);setError("");setPickerRevision(n=>n+1);try{await refresh();setFeedback("États des contrôles actualisés.");}catch(e){setError(e.message);}finally{setBusy(false);}}}>Actualiser les états</button>
      <a className="button button-outline" href="/api/supervision/patrol/schedule?format=csv">Exporter les contrôles (CSV)</a>
    </form>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {feedback&&<p role="status" className="shift-message">{feedback}</p>}
    <div className="assignment-list">
      {plans.map(p=><article key={p.id}>
        <span className="section-kicker">{labels[p.display_status]||"À vérifier"}</span>
        <h3>{p.checkpoint_label}</h3>
        <p>Site : {p.site_name} · Agent : {p.agent_sub}</p>
        <p>Affectation : {p.assignment_title}</p>
        <p>Échéance : {format(p.due_at)} · Tolérance : {p.grace_minutes} min</p>
        {p.visit_at&&<p>Passage attesté : {format(p.visit_at)}</p>}
        {p.status==="scheduled"&&new Date(p.due_at)>new Date()&&<button type="button" className="button button-outline button-small" disabled={busy} onClick={()=>cancel(p.id)}>Annuler la planification</button>}
      </article>)}
      {!reportError&&!plans.length&&<p className="muted">{loading?"Chargement des rondes…":"Aucune ronde planifiée actuellement."}</p>}
    </div>
  </section>;
}
