"use client";
import {useCallback,useEffect,useRef,useState} from "react";
const status={upcoming:"À venir",due:"À effectuer",overdue:"EN RETARD",completed:"Passage enregistré",suspended:"Suspendue"};
const format=value=>new Date(value).toLocaleString("fr-CA",{dateStyle:"medium",timeStyle:"short"});
export default function AgentPatrolSchedule(){
  const [plans,setPlans]=useState([]);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const request=useRef(null);
  const reload=useCallback(async()=>{
    // A manual refresh or a return to this tab supersedes earlier reads.
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);setError("");
    try{
      const r=await fetch("/api/agent/patrol/schedule",{cache:"no-store",signal:controller.signal});
      const json=await r.json();
      if(!r.ok||!Array.isArray(json.plans))throw Error(json.error||"Programme indisponible.");
      if(!controller.signal.aborted)setPlans(json.plans);
    }catch(e){
      if(!controller.signal.aborted){setPlans([]);setError(e.message);}
    }finally{
      if(request.current===controller){request.current=null;setBusy(false);}
    }
  },[]);
  useEffect(()=>{
    function refreshVisible(){
      if(document.hidden){
        request.current?.abort();
        setPlans([]);
      }else reload();
    }
    refreshVisible();
    document.addEventListener("visibilitychange",refreshVisible);
    const timer=window.setInterval(()=>{if(!document.hidden)reload();},60000);
    return ()=>{
      request.current?.abort();
      document.removeEventListener("visibilitychange",refreshVisible);
      window.clearInterval(timer);
    };
  },[reload]);
  return <section className="assignment-panel" aria-label="Programme des rondes">
    <div className="supervision-head"><div><span className="section-kicker">RONDES PLANIFIÉES</span><h2>Mes contrôles attendus</h2></div>
    <button type="button" className="button button-outline button-small" disabled={busy} onClick={reload}>{busy?"Actualisation…":"Actualiser"}</button></div>
    <p className="muted">Ces échéances concernent uniquement vos affectations. Un code lu avant ou après la fenêtre de contrôle ne confirme pas automatiquement ce passage planifié.</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    <div className="assignment-list">
      {plans.map(p=><article key={p.id}><span className="section-kicker">{status[p.display_status]||p.display_status}</span><h3>{p.checkpoint_label}</h3><p>{p.site_name} · {p.assignment_title}</p><p>Prévu : {format(p.due_at)} (+{p.grace_minutes} min)</p>{p.visit_at&&<p>Passage : {format(p.visit_at)}</p>}</article>)}
      {!error&&!plans.length&&<p className="muted">{busy?"Chargement…":"Aucun contrôle prévu dans vos affectations récentes."}</p>}
    </div>
  </section>;
}
