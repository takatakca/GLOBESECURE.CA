"use client";
import { useEffect,useRef,useState } from "react";
import { formatAssignmentTime as when } from "../../lib/assignment-time.mjs";
import { validAgentAgenda } from "../../lib/agent-agenda.mjs";

const labels = { created: "Nouvelle affectation", changed: "Affectation modifiée", cancelled: "Affectation annulée" };

function RecentChanges({page}) {
  const {updates,has_more_updates:more}=page;
  return <section aria-label="Changements récents">
    <h3>Changements des sept derniers jours</h3>
    <p className="muted">Dernier changement par affectation encore visible, toutes pages confondues.
      {" "}Actualisation chaque minute quand cet onglet est visible.</p>
    <p role="status" aria-atomic="true">{updates.length
      ?(more?"Dix avis les plus récents.":updates.length+" avis.")+" Dernier changement le "+when(updates[0].updated_at)+"."
      :"Aucun changement récent dans vos affectations."}</p>
    {updates.length>0&&<details>
      <summary>Consulter les avis</summary>
      <ol>{updates.map(item=><li key={item.id}>
        <strong>{labels[item.kind]}</strong> · {when(item.updated_at)}
        <p>{item.title} · {item.site_label}<br/>{when(item.starts_at)} → {when(item.ends_at)}</p>
      </li>)}</ol>
    </details>}
  </section>;
}

function useAgenda(path) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    const query=new URLSearchParams({view:"updates"});
    if(path.at(-1))query.set("after",path.at(-1));
    let active=null;
    let timer;
    function stop(){
      clearTimeout(timer);
      active?.abort();
      active=null;
    }
    async function refresh(){
      stop();
      if(document.hidden){setResult(null);return;}
      const controller=new AbortController();
      active=controller;
      timer=setTimeout(()=>{
        if(active!==controller)return;
        stop();
        setResult({path,error:"Lecture trop longue. Actualisez vos affectations."});
      },15000);
      try {
        const response=await fetch("/api/agent/assignments?"+query,{cache:"no-store",signal:controller.signal});
        if(active!==controller||document.hidden)return;
        if(response.status===404){
          setResult({path,error:"Cette page n’est plus disponible. Revenez à la première page."});
          return;
        }
        if(!response.ok)throw Error();
        const page=await response.json();
        if(active!==controller||document.hidden)return;
        if(!validAgentAgenda(page,path))throw Error();
        setResult({path,page});
      } catch {
        if(active===controller&&!document.hidden)setResult({path,error:"Lecture impossible. Actualisez vos affectations."});
      } finally {
        if(active===controller)stop();
      }
    }
    refresh();
    document.addEventListener("visibilitychange",refresh);
    const interval=setInterval(()=>{if(!document.hidden)refresh();},60000);
    return ()=>{
      stop();
      clearInterval(interval);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[path]);
  return result?.path===path?result:null;
}

export default function AgentAssignments() {
  const [path,setPath]=useState([null]);
  const current=useAgenda(path);
  const page=current?.page;
  const loading=!current;
  const [busy,setBusy]=useState(false);
  const enrolling=useRef(false);
  const [enrollError,setEnrollError]=useState("");
  const [enrolled,setEnrolled]=useState(false);
  async function enroll() {
    if(enrolling.current||loading)return;
    enrolling.current=true;
    setBusy(true);setEnrollError("");
    try {
      const response=await fetch("/api/agent/roster",{method:"POST",credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok||!data?.ok){setEnrollError(data?.error||"Inscription impossible.");return;}
      setEnrolled(true);
      setPath([...path]);
    } catch{setEnrollError("Impossible de confirmer votre inscription.");}
    finally{enrolling.current=false;setBusy(false);}
  }
  return <div className="assignment-panel">
    <div className="supervision-head"><div><span className="section-kicker">COORDINATION</span><h2>Mes affectations</h2></div><button className="button button-outline button-small" type="button" disabled={busy||loading} onClick={enroll}>{busy?"Enregistrement…":enrolled?"Mettre à jour mon inscription":"M'inscrire aux affectations"}</button></div>
    <p className="muted">Horaires à l’heure de Montréal. Votre identité TAKATAK sert à rejoindre la liste de votre organisation. Seul un superviseur autorisé peut créer ou annuler une affectation.</p>
    {enrollError?<p role="alert" className="form-error">{enrollError}</p>:enrolled&&<p role="status" className="shift-message">Vous êtes inscrit à la liste d’affectation de votre organisation.</p>}
    {page&&<RecentChanges page={page}/>}
    <h3>Mon horaire</h3>
    {page&&<p className="muted">Vérifié le {when(page.checked_at)}</p>}
    <nav aria-label="Pages de mes affectations" style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
      <button className="button button-outline button-small" type="button" disabled={busy||loading} onClick={()=>setPath([...path])}>Actualiser</button>
      {path.length>1&&<button className="button button-outline button-small" type="button" disabled={busy||loading} onClick={()=>setPath([null])}>Première page</button>}
      <button className="button button-outline button-small" type="button" disabled={busy||loading||path.length===1} onClick={()=>setPath(path.slice(0,-1))}>Page précédente</button>
      <span role="status" aria-atomic="true">{loading?"Chargement des affectations…":"Page "+path.length}</span>
      <button className="button button-outline button-small" type="button" disabled={busy||!page?.next_after} onClick={()=>setPath([...path,page.next_after])}>Page suivante</button>
    </nav>
    {current?.error&&<p role="alert" className="form-error">{current.error}</p>}
    <div className="assignment-list" aria-busy={loading}>
      {page?.assignments.map(item=><article key={item.id}><span className="section-kicker">{item.status==="cancelled"?"ANNULÉ":"PLANIFIÉ"}</span><h3>{item.title}</h3><p>{item.site_label}</p><p>{when(item.starts_at)} → {when(item.ends_at)}</p></article>)}
      {page?.assignments.length===0&&<p className="muted">Aucune affectation sur cette page.</p>}
    </div>
  </div>;
}
