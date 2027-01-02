"use client";
import {useEffect,useState} from "react";
import {patrolLabels,validPatrolPage} from "../../lib/agent-patrol.mjs";
import {formatMontrealTime as format} from "../../lib/montreal-clock.mjs";

async function readPage(path,signal){
  const params=new URLSearchParams({view:"page"});
  if(path.length)params.set("after",path.at(-1));
  const response=await fetch("/api/agent/patrol/schedule?"+params,{cache:"no-store",signal});
  if(response.status===404)return {error:"Cette page n’est plus disponible. Revenez au début du programme."};
  if(!response.ok)throw Error();
  const page=await response.json();
  if(!validPatrolPage(page,path))throw Error();
  return {page};
}

function useVisiblePage(path){
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let active=null;
    async function refreshVisible(){
      active?.abort();
      active=null;
      if(document.hidden){setResult(null);return;}
      const controller=new AbortController();
      active=controller;
      const timeout=setTimeout(()=>controller.abort(),15000);
      setResult(previous=>({path,busy:true,page:previous?.path===path?previous.page:null}));
      try{
        const value=await readPage(path,controller.signal);
        if(active===controller&&!document.hidden)setResult({path,...value});
      }catch{
        if(active===controller&&!document.hidden)setResult({path,error:"Programme indisponible. Actualisez la page."});
      }finally{
        clearTimeout(timeout);
        if(active===controller)active=null;
      }
    }
    refreshVisible();
    document.addEventListener("visibilitychange",refreshVisible);
    const timer=window.setInterval(()=>{if(!document.hidden)refreshVisible();},60000);
    return ()=>{
      active?.abort();
      active=null;
      document.removeEventListener("visibilitychange",refreshVisible);
      window.clearInterval(timer);
    };
  },[path]);
  return result?.path===path?result:{busy:true};
}

export default function AgentPatrolSchedule(){
  const [path,setPath]=useState([]);
  const {page,busy=false,error}=useVisiblePage(path);
  return <section className="assignment-panel" aria-label="Programme des rondes">
    <div className="supervision-head"><div><span className="section-kicker">RONDES PLANIFIÉES</span><h2>Mes contrôles attendus</h2></div>
    <button type="button" className="button button-outline button-small" disabled={busy} onClick={()=>setPath([...path])}>{busy?"Actualisation…":"Actualiser"}</button></div>
    <p className="muted">Les heures sont celles de Montréal. Ces échéances concernent uniquement vos affectations. Un code lu avant ou après la fenêtre de contrôle ne confirme pas automatiquement ce passage planifié.</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    <nav className="shift-buttons" aria-label="Pages du programme de rondes">
      <button type="button" className="button button-outline button-small" disabled={busy||!path.length}
        onClick={()=>setPath([])}>Première page</button>
      <button type="button" className="button button-outline button-small" disabled={busy||!path.length}
        onClick={()=>setPath(path.slice(0,-1))}>Page précédente</button>
      <button type="button" className="button button-outline button-small" disabled={busy||!page?.next_after}
        onClick={()=>setPath([...path,page.next_after])}>Page suivante</button>
    </nav>
    {busy&&!page&&<p role="status">Chargement du programme…</p>}
    {page&&<p role="status">Page {path.length+1} · {page.plans.length} sur cette page · Vérifié le {format(page.checked_at)}</p>}
    <div className="assignment-list">
      {page?.plans.map(p=><article key={p.id}>
        <span className="section-kicker">{patrolLabels[p.display_status]}</span>
        <h3>{p.checkpoint_label}</h3><p>{p.site_name} · {p.assignment_title}</p>
        <p>Prévu le {format(p.due_at)} (+{p.grace_minutes} min)</p>
        {p.visit_at&&<p>Passage le {format(p.visit_at)}</p>}
      </article>)}
      {page&&!page.plans.length&&<p className="muted">{path.length
        ?"Aucun autre contrôle sur cette page. Revenez au début du programme."
        :"Aucun contrôle prévu dans vos affectations récentes."}</p>}
    </div>
  </section>;
}
