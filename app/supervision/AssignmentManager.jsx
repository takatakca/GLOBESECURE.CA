"use client";
import { useEffect,useState } from "react";
import SiteManager from "./SiteManager";
import { SiteNavigation, siteOptions, useSiteDirectory } from "./SiteDirectory";
import { validAssignmentId } from "../../lib/assignments.mjs";
import { validAssignmentRevision } from "../../lib/reschedule.mjs";
const displayDate=(v)=>new Date(v).toLocaleString("fr-CA",{dateStyle:"medium",timeStyle:"short"});
function localDate(value){
  if(!value)return "";
  const date=new Date(value);
  return new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,16);
}
async function fetchPage(query,signal) {
  const params=new URLSearchParams({rosterPage:String(query.rosterPage)});
  const after=query.path.at(-1);
  if(after)params.set("after",after);
  const response=await fetch("/api/supervision/assignments?"+params,{cache:"no-store",signal});
  if(response.status===404)return {error:"Cette page n’est plus disponible. Revenez à la première page."};
  const page=await response.json();
  if(!response.ok||!Array.isArray(page?.assignments)||!Array.isArray(page.roster)||
     page.assignments.length>200||page.roster.length>200||
     page.assignments.some(item=>!validAssignmentId(item?.id)||!validAssignmentRevision(item.revision))||
     page.roster_page!==query.rosterPage||typeof page.roster_has_more!=="boolean"||
     (page.next_after!==null&&(!validAssignmentId(page.next_after)||
       page.next_after!==page.assignments.at(-1)?.id||query.path.includes(page.next_after))))throw Error();
  return {page};
}

function useAssignmentPage(query) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    let current=true;
    fetchPage(query,controller.signal).then(value=>{
      if(current)setResult({query,...value});
    }).catch(()=>{
      if(current)setResult({query,error:"Lecture des affectations impossible. Actualisez la liste."});
    }).finally(()=>clearTimeout(timeout));
    return ()=>{current=false;clearTimeout(timeout);controller.abort();};
  },[query]);
  return result?.query===query?result:null;
}

export default function AssignmentManager(){
  const [query,setQuery]=useState({path:[null],rosterPage:1});
  const {path,rosterPage}=query;
  const result=useAssignmentPage(query);
  const page=result?.page;
  const directory=useSiteDirectory("active");
  const [agent,setAgent]=useState("");
  const [siteId,setSiteId]=useState("");
  const sites=siteOptions(directory.page,siteId);
  const [formRevision,setFormRevision]=useState(0);
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState("");
  const [editing,setEditing]=useState(null);
  const [stale,setStale]=useState(false);
  const [history,setHistory]=useState(null);

  function navigate(changes) {
    setHistory(null);
    setMessage("");
    setQuery(current=>({...current,...changes}));
  }
  function edit(item) {
    setAgent(item?.agent_sub||"");
    setSiteId(item?.site_id||"");
    directory.first(item?.site_id||"");
    setEditing(item);
    setStale(false);
    setMessage("");
    setFormRevision(value=>value+1);
  }
  const activeSite=sites.some(site=>site.id===siteId);
  const disabled=working||stale||!page||!agent||!activeSite;
  async function create(event) {
    event.preventDefault();
    if(disabled)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const input=Object.fromEntries(new FormData(form));
    if(input.agentSub!==agent||input.siteId!==siteId){
      setMessage("Vérifiez l’agent et le site sélectionnés.");
      return;
    }
    const start=new Date(input.startsAt),end=new Date(input.endsAt);
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())){setMessage("Dates invalides.");return;}
    input.startsAt=start.toISOString();input.endsAt=end.toISOString();
    setWorking(true);setMessage("");
    try {
      const uri=editing?"/api/supervision/assignments/reschedule":"/api/supervision/assignments";
      if(editing){
        input.assignmentId=editing.id;
        input.expectedRevision=editing.revision;
      }
      const response=await fetch(uri,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
      const result=await response.json();
      if(editing&&response.status===409&&result.code==="STALE_ASSIGNMENT"){
        // Preserve the original and the local draft. Never silently attach
        // the newly read revision to values from a previous edit.
        setStale(true);
        navigate({path:[null]});
        return;
      }
      if(!response.ok)throw new Error(result.error||"Création impossible.");
      edit(null);
      navigate({path:[null]});
      setMessage(editing?"Affectation modifiée et historisée.":"Affectation créée pour l’agent autorisé.");
    }catch(error){setMessage(error.message);}finally{setWorking(false);}
  }
  async function showHistory(id) {
    if(history?.id===id){setHistory(null);return;}
    setWorking(true);setMessage("");
    try {
      const response=await fetch("/api/supervision/assignments/history?"+new URLSearchParams({id}),{cache:"no-store"});
      const payload=await response.json();
      if(!response.ok)throw Error(payload.error||"Historique indisponible.");
      setHistory({id,events:payload.events||[]});
    }catch(error){setMessage(error.message);}
    finally{setWorking(false);}
  }
  async function cancel(id){
    if(working||!window.confirm("Annuler cette affectation ?"))return;
    setWorking(true);setMessage("");
    try{
      const response=await fetch("/api/supervision/assignments",{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:"cancel"})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Annulation impossible.");
      if(editing?.id===id)edit(null);
      navigate({});
      setMessage("Affectation annulée. Modification enregistrée dans le journal.");
    }catch(error){setMessage(error.message);}finally{setWorking(false);}
  }
  const pinned=!!agent&&!page?.roster.some(item=>item.agent_sub===agent);
  const reading=!result;
  return <><SiteManager onChanged={()=>directory.first(siteId)}/><section className="assignment-panel" aria-label="Planification des agents">
    <div className="supervision-head"><div><span className="section-kicker">GESTION DES MANDATS</span><h2>Planifier les affectations</h2></div>
      <button type="button" className="button button-outline button-small" disabled={working||reading}
        onClick={()=>navigate({})}>Actualiser les listes</button>
    </div>
    <p className="muted">Les agents s’inscrivent depuis leur espace TAKATAK. Seuls les horaires de votre organisation sont visibles.
      Les chevauchements sont refusés côté serveur.</p>
    {result?.error&&<p role="alert" className="form-error">{result.error}</p>}
    <nav className="shift-buttons" aria-label="Pages des agents inscrits">
      <button type="button" className="button button-outline button-small" disabled={working||reading||rosterPage===1}
        onClick={()=>navigate({rosterPage:1})}>Premiers agents</button>
      <button type="button" className="button button-outline button-small" disabled={working||reading||rosterPage===1}
        onClick={()=>navigate({rosterPage:rosterPage-1})}>Agents précédents</button>
      <button type="button" className="button button-outline button-small" disabled={working||!page?.roster_has_more}
        onClick={()=>navigate({rosterPage:rosterPage+1})}>Agents suivants</button>
    </nav>
    {page&&<p role="status">Agents inscrits · page {rosterPage} · {page.roster.length} sur cette page</p>}
    {page&&!page.roster.length&&<p className="muted">{rosterPage===1
      ?"Aucun agent inscrit pour le moment. L’agent peut s’inscrire depuis son espace."
      :"Aucun agent sur cette page. Revenez aux premiers agents."}</p>}
    {editing&&<p role="status">Modification du mandat « {editing.title} » du {displayDate(editing.starts_at)} pour {editing.agent_sub}.</p>}
    {stale&&<p role="alert" className="form-error">
      Ce mandat a changé depuis son ouverture. Vos saisies sont conservées ici et n’ont pas été enregistrées.
      Comparez-les à la liste actualisée, puis quittez la modification et rouvrez le mandat pour reprendre.
    </p>}
    <SiteNavigation label="Sites actifs pour l’affectation" directory={directory} selected={siteId} busy={working}/>
    {directory.page&&siteId&&!activeSite&&<p role="alert" className="form-error">
      Le site sélectionné n’est plus disponible. Choisissez un site actif pour continuer.
    </p>}
    <form key={formRevision} className="assignment-form" method="post" onSubmit={create}>
      <label>Agent inscrit *
        <select name="agentSub" required value={agent} disabled={working||!page} onChange={event=>setAgent(event.target.value)}>
          <option value="">Sélectionner un agent</option>
          {pinned&&<option value={agent}>{agent} · sélection conservée</option>}
          {page?.roster.map(item=><option key={item.agent_sub} value={item.agent_sub}>{item.agent_sub}</option>)}
        </select>
      </label>
      <label>Nom du mandat *<input name="title" required minLength="5" maxLength="140" defaultValue={editing?.title||""} placeholder="Surveillance du hall" /></label>
      <label>Site actif *
        <select name="siteId" required disabled={working||!sites.length} value={activeSite?siteId:""}
          onChange={event=>setSiteId(event.target.value)}>
          <option value="">Sélectionner un site</option>
          {sites.map(site=><option key={site.id} value={site.id}>{site.name}{site.city?" · "+site.city:""}
            {site===directory.page.selected?" · sélection conservée":""}</option>)}
        </select>
      </label>
      <label>Début (heure locale) *<input name="startsAt" type="datetime-local" required defaultValue={localDate(editing?.starts_at)} /></label>
      <label>Fin (heure locale) *<input name="endsAt" type="datetime-local" required defaultValue={localDate(editing?.ends_at)} /></label>
      <button type="submit" className="button button-primary" disabled={disabled}>
        {editing?"Enregistrer la modification ↗":"Créer l’affectation ↗"}
      </button>
      {editing&&<button type="button" disabled={working} className="button button-outline" onClick={()=>edit(null)}>
        {stale?"Quitter et effacer mes saisies":"Quitter la modification"}
      </button>}
    </form>
    {directory.page&&!sites.length&&<p className="muted">Aucun site actif sur cette page.</p>}
    {message&&<p role="status" className="shift-message">{message}</p>}
    <h3>Affectations</h3>
    <nav className="shift-buttons" aria-label="Pages des affectations de l’organisation">
      <button className="button button-outline button-small" type="button" disabled={working||reading||path.length===1}
        onClick={()=>navigate({path:[null]})}>Première page</button>
      <button className="button button-outline button-small" type="button" disabled={working||reading||path.length===1}
        onClick={()=>navigate({path:path.slice(0,-1)})}>Page précédente</button>
      <button className="button button-outline button-small" type="button" disabled={working||!page?.next_after}
        onClick={()=>navigate({path:[...path,page.next_after]})}>Page suivante</button>
    </nav>
    {reading&&<p role="status">Chargement des listes…</p>}
    {page&&<p role="status">Affectations · page {path.length} · {page.assignments.length} sur cette page</p>}
    <div className="assignment-list">
      {page?.assignments.map(item=><article key={item.id}>
        {stale&&editing?.id===item.id&&<p><strong>Version actualisée de votre mandat</strong></p>}
        <span className="section-kicker">{item.status==="cancelled"?"ANNULÉ":"PLANIFIÉ"}</span>
        <h3>{item.title}</h3><p>Site · {item.site_label}</p><p>Agent · {item.agent_sub}</p>
        <p>{displayDate(item.starts_at)} → {displayDate(item.ends_at)}</p>
        <button className="button button-outline button-small" type="button" disabled={working}
          onClick={()=>showHistory(item.id)}>{history?.id===item.id?"Fermer l’historique":"Historique"}</button>
        {item.status==="scheduled"&&<>
          <button className="button button-outline button-small" type="button" disabled={working||!!editing}
            onClick={()=>edit(item)}>Modifier / réaffecter</button>
          <button className="button button-outline button-small" type="button" disabled={working}
            onClick={()=>cancel(item.id)}>Annuler l’affectation</button>
        </>}
      </article>)}
      {page&&!page.assignments.length&&<p className="muted">Aucune affectation sur cette page.</p>}
    </div>
    {history&&<aside className="assignment-history" aria-live="polite">
      <h3>Historique des changements</h3>
      {history.events.map((event,index)=><article key={index}>
        <p><strong>{displayDate(event.changed_at)}</strong> · Superviseur : {event.actor_sub}</p>
        <p>Avant : {event.previous_values?.title} · {event.previous_values?.agentSub} · {event.previous_values?.siteLabel}</p>
        <p>Après : {event.current_values?.title} · {event.current_values?.agentSub} · {event.current_values?.siteLabel}</p>
      </article>)}
      {!history.events.length&&<p>Aucune modification d’horaire enregistrée.</p>}
    </aside>}
  </section></>;
}
