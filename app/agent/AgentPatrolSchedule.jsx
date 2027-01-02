"use client";
import {useLayoutEffect,useRef,useState} from "react";
import {flushSync} from "react-dom";
import {patrolLabels} from "../../lib/agent-patrol.mjs";
import {watchAgentPatrol} from "../../lib/agent-patrol-watch.mjs";
import {formatMontrealTime as format} from "../../lib/montreal-clock.mjs";

function useVisiblePage(path,focus){
  const [result,setResult]=useState(null);
  const lastCheck=useRef(null);
  useLayoutEffect(()=>watchAgentPatrol(path,next=>{
    if(!next){
      // Remove the cards before the browser snapshots the history entry.
      flushSync(()=>setResult(null));
      return;
    }
    if(next.page)lastCheck.current=next.page.checked_at;
    setResult({path,focus,...next});
  },{minimumCheckedAt:lastCheck.current,focus}),[path,focus]);
  return result?.path===path&&result.focus===focus?result:{busy:true};
}

export default function AgentPatrolSchedule(){
  const [path,setPath]=useState([]);
  const [focus,setFocus]=useState(null);
  const {page,busy=false,error,expired=0}=useVisiblePage(path,focus);
  return <section className="assignment-panel" aria-label="Programme des rondes">
    <div className="supervision-head"><div><span className="section-kicker">RONDES PLANIFIÉES</span><h2>Mes contrôles attendus</h2></div>
    <button type="button" className="button button-outline button-small" disabled={busy} onClick={()=>setPath([...path])}>{busy?"Actualisation…":"Actualiser"}</button></div>
    <p className="muted">Les heures sont celles de Montréal. Ces échéances concernent uniquement vos affectations. Un code lu avant ou après la fenêtre de contrôle ne confirme pas automatiquement ce passage planifié.</p>
    <div className="shift-buttons" role="group" aria-label="Contrôles à afficher">
      {[[null,"Tout le programme"],["due","À effectuer maintenant"]].map(([value,label])=>
        <button key={label} className={`button button-small ${focus===value?"button-primary":"button-outline"}`}
          type="button" aria-pressed={focus===value}
          onClick={()=>{if(value!==focus){setPath([]);setFocus(value);}}}>{label}</button>)}
    </div>
    {focus&&<p className="muted">Contrôles sans passage confirmé dont la fenêtre est ouverte à la dernière vérification.
      Les contrôles disparaissent à la fin du délai ou de l’affectation. Actualisation chaque minute quand cet onglet est visible.</p>}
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
    {page&&<p role="status">{focus?"À effectuer maintenant":"Tout le programme"} · Page {path.length+1} · {page.plans.length} sur cette page · Vérifié le <time dateTime={page.checked_at}>{format(page.checked_at)}</time></p>}
    {expired>0&&<p role="status">{expired===1?"Un contrôle retiré à échéance.":`${expired} contrôles retirés à échéance.`} Actualisez pour vérifier les contrôles encore ouverts.</p>}
    <div className="assignment-list">
      {page?.plans.map(p=><article key={p.id}>
        <span className="section-kicker">{patrolLabels[p.display_status]}</span>
        <h3>{p.checkpoint_label}</h3><p>{p.site_name} · {p.assignment_title}</p>
        <p>Prévu le {format(p.due_at)} (+{p.grace_minutes} min)</p>
        {p.visit_at&&<p>Passage le {format(p.visit_at)}</p>}
      </article>)}
      {page&&!page.plans.length&&!expired&&<p className="muted">{path.length
        ?"Aucun autre contrôle sur cette page. Revenez au début du programme."
        :focus?"Aucun contrôle à effectuer à la dernière vérification."
        :"Aucun contrôle prévu dans vos affectations récentes."}</p>}
    </div>
  </section>;
}
