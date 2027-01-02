"use client";
import { useCallback,useEffect,useLayoutEffect,useReducer,useRef,useState } from "react";
import { flushSync } from "react-dom";
import SiteManager from "./SiteManager";
import AssignmentHistory from "./AssignmentHistory";
import AssignmentReview from "./AssignmentReview";
import { SiteNavigation, siteOptions, useSiteDirectory } from "./SiteDirectory";
import { MAX_SHIFT_HOURS } from "../../lib/assignments.mjs";
import { assignmentTimes, formatAssignmentTime as displayDate } from "../../lib/assignment-time.mjs";
import AssignmentHours from "./AssignmentHours";
import { requestedAssignmentEdit, saveAssignment } from "../../lib/assignment-receipt.mjs";
import { validAssignmentDay } from "../../lib/assignment-day.mjs";
import { fetchSupervisorList } from "../../lib/supervisor-list.mjs";
import { initialPlanningState, planningState, watchPlanningHistory } from "../../lib/planning-access.mjs";

const saveErrors={
  invalid:"Vérifiez le titre, le site et les heures du mandat. Le début doit être dans les 120 prochains jours ou dater de moins de cinq minutes.",
  missing:"Le mandat, l’agent ou le site n’est plus disponible. Vérifiez les listes.",
  conflict:"Conflit de planification. Vérifiez les autres quarts de cet agent.",
};

function useAssignmentPage(query,dispatch) {
  useEffect(()=>{
    if(!query)return;
    const controller=new AbortController();
    function finish(result){
      if(controller.signal.aborted)return;
      clearTimeout(timeout);
      dispatch({type:"read",query,result});
    }
    const timeout=setTimeout(()=>{
      finish({error:"Lecture trop longue. Actualisez les listes pour réessayer."});
      controller.abort();
    },15000);
    fetchSupervisorList(query,controller.signal).then(value=>{
      if(!value)throw Error();
      if(value.missing)finish({error:"Cette page n’est plus disponible. Revenez à la première page."});
      else finish(value);
    }).catch(()=>{
      finish({error:"Lecture des affectations impossible. Actualisez la liste."});
    });
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[query,dispatch]);
}

export default function AssignmentManager(){
  const [{owner,query,result,denied,suspended},dispatch]=useReducer(planningState,null,initialPlanningState);
  const onDenied=useCallback(()=>dispatch({type:"deny",owner}),[owner]);
  useLayoutEffect(()=>watchPlanningHistory(()=>{
    // Complete the unmount before the browser snapshots this document.
    flushSync(()=>dispatch({type:"suspend"}));
  }),[]);
  useAssignmentPage(query,dispatch);
  // Unmount the entire editor on an explicit refusal, including pinned
  // choices, the previous assignment and its history. Ordinary read errors
  // leave the local draft mounted, with submission disabled.
  if(denied||suspended)return <section className="assignment-panel" aria-label="Planification des agents">
    <p role="alert" className="form-error">{result?.error
      ?"Accès non confirmé. La planification reste fermée."
      :suspended?"Planification masquée après navigation. Les listes et la saisie locale ont été retirées."
      :"Accès à la planification refusé. La saisie locale a été effacée."}</p>
    <p>Si une modification était en cours, elle a pu être enregistrée. Vérifiez les listes avant de la reprendre.
      Aucune demande ne sera renvoyée automatiquement.</p>
    {query&&<p role="status">Vérification de l’accès…</p>}
    <button type="button" disabled={!!query} className="button button-outline button-small"
      onClick={()=>dispatch({type:"retry",owner})}>Vérifier de nouveau l’accès</button>
  </section>;
  return <AssignmentPanel query={query} result={result} onDenied={onDenied}
    onNavigate={changes=>dispatch({type:"navigate",owner,changes})}/>;
}

function AssignmentPanel({query,onNavigate,result,onDenied}){
  const {path,rosterPage,day}=query;
  const dayField=useRef(null);
  const page=result?.page;
  const directory=useSiteDirectory("active",onDenied);
  const [agent,setAgent]=useState("");
  const [siteId,setSiteId]=useState("");
  const sites=siteOptions(directory.page,siteId);
  const [formRevision,setFormRevision]=useState(0);
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState("");
  const [editing,setEditing]=useState(null);
  const [pendingReview,setPendingReview]=useState(null);
  const review=pendingReview?.outcome==="uncertain";
  const stale=pendingReview&&!review?pendingReview.outcome:false;
  const saving=useRef(null);
  useEffect(()=>()=>saving.current?.abort(),[]);
  const [history,setHistory]=useState(null);

  function navigate(changes) {
    setHistory(null);
    setMessage("");
    onNavigate(changes);
  }
  function filterDay(event){
    event.preventDefault();
    if(working)return;
    const field=dayField.current;
    if(field.value&&!validAssignmentDay(field.value))field.setCustomValidity("Choisissez une date valide.");
    if(field.reportValidity())navigate({day:field.value,path:[null]});
  }
  function edit(item) {
    setAgent(item?.agent_sub||"");
    setSiteId(item?.site_id||"");
    directory.first(item?.site_id||"");
    setEditing(item);
    setPendingReview(null);
    setMessage("");
    setFormRevision(value=>value+1);
  }
  const activeSite=sites.find(site=>site.id===siteId&&site.active===true);
  const locked=working||review||Boolean(stale);
  const disabled=locked||!page||!agent||!activeSite;
  async function create(event) {
    event.preventDefault();
    if(disabled||saving.current)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const input=Object.fromEntries(new FormData(form));
    if(input.agentSub!==agent||input.siteId!==siteId){
      setMessage("Vérifiez l’agent et le site sélectionnés.");
      return;
    }
    const times=assignmentTimes(input,editing);
    if(!times){
      setMessage(`Vérifiez les heures de Montréal et leur occurrence. La fin doit suivre le début de ${MAX_SHIFT_HOURS} heures au maximum.`);
      return;
    }
    delete input.startsAtOccurrence;
    delete input.endsAtOccurrence;
    Object.assign(input,times);
    const controller=new AbortController();
    saving.current=controller;
    setWorking(true);setMessage("");
    try {
      if(editing){
        input.assignmentId=editing.id;
        input.expectedRevision=editing.revision;
      }
      const submittedAt=Date.now();
      const outcome=await saveAssignment(input,activeSite.name,controller.signal,{now:submittedAt});
      if(controller.signal.aborted)return;
      if(outcome==="denied")return onDenied();
      if(outcome==="uncertain"||outcome==="stale"||outcome==="started"){
        // Preserve the original and the local draft. Never silently attach
        // the newly read revision to values from a previous edit.
        setPendingReview({outcome,requested:editing?requestedAssignmentEdit(input,activeSite.name,submittedAt):null});
        navigate({path:[null]});
        return;
      }
      if(outcome!=="saved"){
        setMessage(saveErrors[outcome]||"Enregistrement indisponible.");
        return;
      }
      edit(null);
      navigate({path:[null]});
      setMessage(editing?"Affectation modifiée et historisée.":"Affectation créée pour l’agent autorisé.");
    }finally{
      if(saving.current===controller)saving.current=null;
      if(!controller.signal.aborted)setWorking(false);
    }
  }
  async function cancel(id){
    if(working||saving.current||!window.confirm("Annuler cette affectation ?"))return;
    const controller=new AbortController();
    saving.current=controller;
    setWorking(true);setMessage("");
    try{
      const response=await fetch("/api/supervision/assignments",{method:"PATCH",signal:controller.signal,credentials:"same-origin",mode:"same-origin",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:"cancel"})});
      if(controller.signal.aborted)return;
      if(response.status===401||response.status===403)return onDenied();
      const result=await response.json();
      if(controller.signal.aborted)return;
      if(!response.ok)throw new Error(result.error||"Annulation impossible.");
      if(editing?.id===id)edit(null);
      navigate({});
      setMessage("Affectation annulée. Modification enregistrée dans le journal.");
    }catch(error){if(!controller.signal.aborted)setMessage(error.message);}
    finally{
      if(saving.current===controller)saving.current=null;
      if(!controller.signal.aborted)setWorking(false);
    }
  }
  const pinned=!!agent&&!page?.roster.some(item=>item.agent_sub===agent);
  const reading=!result;
  return <><SiteManager onDenied={onDenied} onChanged={()=>directory.first(siteId)}/><section className="assignment-panel" aria-label="Planification des agents">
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
    {editing&&<p role="status">Modification du mandat « {editing.title} » pour {editing.agent_sub}.
      {" "}Horaire enregistré du {displayDate(editing.starts_at)} au {displayDate(editing.ends_at)}.
      {" "}Les secondes sont conservées pour chaque heure inchangée.</p>}
    {stale&&<p role="alert" className="form-error">
      {stale==="started"?"Le mandat a commencé pendant le traitement.":"Ce mandat a changé depuis son ouverture."}{" "}
      La modification a été refusée. Votre saisie est conservée pour comparaison.
    </p>}
    {review&&<div>
      <p role="alert" className="form-error">
        Enregistrement non confirmé. Vos saisies sont conservées. Vérifiez les affectations et leur historique
        avant de reprendre. Le serveur a pu enregistrer ce mandat. Aucune demande ne sera renvoyée automatiquement.
      </p>
      {!editing&&<>
        <button type="button" disabled={working||!page} className="button button-outline button-small"
          onClick={()=>setPendingReview(null)}>J’ai vérifié la liste, reprendre sans envoyer</button>{" "}
        <button type="button" disabled={working} className="button button-outline button-small"
          onClick={()=>edit(null)}>Effacer la saisie sans envoyer</button>
      </>}
    </div>}
    {editing&&pendingReview&&<AssignmentReview opened={editing} requested={pendingReview.requested} stale={stale}
      onDenied={onDenied} onReopen={edit} onResume={()=>setPendingReview(null)} onDismiss={()=>edit(null)} />}
    <SiteNavigation label="Sites actifs pour l’affectation" directory={directory} selected={siteId} busy={working}/>
    {directory.page&&siteId&&!activeSite&&<p role="alert" className="form-error">
      Le site sélectionné n’est plus disponible. Choisissez un site actif pour continuer.
    </p>}
    <form key={formRevision} className="assignment-form" method="post" onSubmit={create}>
      <label>Agent inscrit *
        <select name="agentSub" required value={agent} disabled={locked||!page} onChange={event=>setAgent(event.target.value)}>
          <option value="">Sélectionner un agent</option>
          {pinned&&<option value={agent}>{agent} · sélection conservée</option>}
          {page?.roster.map(item=><option key={item.agent_sub} value={item.agent_sub}>{item.agent_sub}</option>)}
        </select>
      </label>
      <label>Nom du mandat *<input name="title" disabled={locked} required minLength="5" maxLength="140" defaultValue={editing?.title||""} placeholder="Surveillance du hall" /></label>
      <label>Site actif *
        <select name="siteId" required disabled={locked||!sites.length} value={activeSite?siteId:""}
          onChange={event=>setSiteId(event.target.value)}>
          <option value="">Sélectionner un site</option>
          {sites.map(site=><option key={site.id} value={site.id}>{site.name}{site.city?" · "+site.city:""}
            {site===directory.page.selected?" · sélection conservée":""}</option>)}
        </select>
      </label>
      <AssignmentHours editing={editing} disabled={locked}/>
      <button type="submit" className="button button-primary" disabled={disabled}>
        {editing?"Enregistrer la modification ↗":"Créer l’affectation ↗"}
      </button>
      {editing&&!review&&!stale&&<button type="button" disabled={working} className="button button-outline" onClick={()=>edit(null)}>
        Quitter la modification
      </button>}
    </form>
    {!directory.search&&directory.page&&!sites.length&&<p className="muted">Aucun site actif sur cette page.</p>}
    {message&&<p role="status" className="shift-message">{message}</p>}
    <h3>Affectations</h3>
    <form className="assignment-form" aria-label="Recherche des affectations par jour" onSubmit={filterDay}>
      <label>Jour de travail à Montréal
        <input ref={dayField} type="date" min="0001-01-01" max="9999-12-31" disabled={working}
          aria-controls="assignment-results" onInput={event=>event.currentTarget.setCustomValidity("")}/>
      </label>
      <button className="button button-outline button-small" type="submit" disabled={working}
        aria-controls="assignment-results">Appliquer la date</button>
      {day&&<button className="button button-outline button-small" type="button" disabled={working}
        aria-controls="assignment-results" onClick={()=>{
          dayField.current.value="";
          dayField.current.setCustomValidity("");
          navigate({day:"",path:[null]});
          dayField.current.focus();
        }}>Voir toutes les dates</button>}
    </form>
    <p className="muted">La recherche inclut les quarts commencés la veille qui se poursuivent après minuit.
      La liste couvre les 14 derniers jours et les quarts à venir.</p>
    <nav className="shift-buttons" aria-label="Pages des affectations de l’organisation">
      <button className="button button-outline button-small" type="button" disabled={working||reading||path.length===1}
        onClick={()=>navigate({path:[null]})}>Première page</button>
      <button className="button button-outline button-small" type="button" disabled={working||reading||path.length===1}
        onClick={()=>navigate({path:path.slice(0,-1)})}>Page précédente</button>
      <button className="button button-outline button-small" type="button" disabled={working||!page?.next_after}
        onClick={()=>navigate({path:[...path,page.next_after]})}>Page suivante</button>
    </nav>
    {reading&&<p role="status">Chargement des listes…</p>}
    {page&&<p role="status">{day?"Journée du "+day+" à Montréal":"Toutes les dates"} · page {path.length} · {page.assignments.length} sur cette page</p>}
    <div id="assignment-results" className="assignment-list" aria-busy={reading}>
      {page?.assignments.map(item=><article key={item.id} className={history===item.id?"history-open":undefined}>
        {stale&&editing?.id===item.id&&<p><strong>Version actualisée de votre mandat</strong></p>}
        <span className="section-kicker">{item.status==="cancelled"?"ANNULÉ":"PLANIFIÉ"}</span>
        <h3>{item.title}</h3><p>Site · {item.site_label}</p><p>Agent · {item.agent_sub}</p>
        <p>{displayDate(item.starts_at)} → {displayDate(item.ends_at)}</p>
        <button className="button button-outline button-small" type="button" disabled={working}
          aria-expanded={history===item.id}
          onClick={()=>setHistory(history===item.id?null:item.id)}>{history===item.id?"Fermer l’historique":"Historique"}</button>
        {item.status==="scheduled"&&<>
          <button className="button button-outline button-small" type="button" disabled={locked||!!editing}
            onClick={()=>edit(item)}>Modifier / réaffecter</button>
          <button className="button button-outline button-small" type="button" disabled={working}
            onClick={()=>cancel(item.id)}>Annuler l’affectation</button>
        </>}
        {history===item.id&&<AssignmentHistory id={item.id} revision={item.revision} onDenied={onDenied}/>}
      </article>)}
      {page&&!page.assignments.length&&<p className="muted">
        {day&&path.length===1?"Aucune affectation visible pour cette journée.":"Aucune affectation sur cette page."}
      </p>}
    </div>
  </section></>;
}
