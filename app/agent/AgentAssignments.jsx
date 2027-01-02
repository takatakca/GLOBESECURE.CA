"use client";
import { useCallback,useId,useLayoutEffect,useMemo,useRef,useState } from "react";
import { flushSync } from "react-dom";
import { formatAssignmentTime as when } from "../../lib/assignment-time.mjs";
import { watchAgentAgenda } from "../../lib/agent-agenda-watch.mjs";
import { submitEnrollment } from "../../lib/agent-enrollment.mjs";
import { agendaDayLinks, validAssignmentDay } from "../../lib/assignment-day.mjs";
import { noticeDays, noticePosition } from "../../lib/agent-notice.mjs";
import { planAgendaPage, formatPlannedDuration } from "../../lib/agenda-duration.mjs";

const labels = { created: "Nouvelle affectation", changed: "Affectation modifiée", cancelled: "Affectation annulée" };
const phases = { upcoming: "HORAIRE À VENIR", current: "HORAIRE EN COURS", past: "HORAIRE PASSÉ", cancelled: "ANNULÉ" };

function RecentChanges({page,busy,openNotice}) {
  const {updates,has_more_updates:more}=page;
  return <section aria-label="Changements récents">
    <h3>Changements des sept derniers jours</h3>
    <p className="muted">Dernier changement par affectation encore visible, toutes dates et pages confondues.
      {" "}Actualisation chaque minute quand cet onglet est visible.</p>
    <p role="status" aria-atomic="true">{updates.length
      ?(more?"Dix avis les plus récents.":updates.length+" avis.")+" Dernier changement le "+when(updates[0].updated_at)+"."
      :"Aucun changement récent dans vos affectations."}</p>
    {updates.length>0&&<details>
      <summary>Consulter les avis</summary>
      <ol>{updates.map(item=><li key={item.id}>
        <strong>{labels[item.kind]}</strong> · {when(item.updated_at)}
        <p>{item.title} · {item.site_label}<br/>{when(item.starts_at)} → {when(item.ends_at)}</p>
        <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
          {noticeDays(item).map(date=><button type="button" key={date} className="button button-outline button-small"
            aria-label={`Voir l’horaire du ${date} pour ${item.title}, ${item.site_label}`}
            disabled={busy} onClick={()=>openNotice(item,date)}>Voir l’horaire du {date}</button>)}
        </div>
      </li>)}</ol>
    </details>}
  </section>;
}

export default function AgentAssignments() {
  const [path,setPath]=useState([null]);
  const [day,setDay]=useState(null);
  const [draftDay,setDraftDay]=useState("");
  const [notice,setNotice]=useState(null);
  const heading=useRef(null);
  const markedCard=useRef(null);
  const jumpHeading=useRef(null);
  const prefix=useId();
  const [result,setResult]=useState(null);
  const [denied,setDenied]=useState(false);
  const lastCheck=useRef(null);
  const current=result?.path===path&&result.day===day?result:null;
  const page=current?.page;
  const {planned,currentIndex,nextIndex}=useMemo(()=>planAgendaPage(page,day),[page,day]);
  const shortcuts=page?agendaDayLinks(page.checked_at,day):[];
  const position=page&&notice?noticePosition(page,notice):null;
  const loading=!current;
  const [busy,setBusy]=useState(false);
  const enrolling=useRef(null);
  const [enrollError,setEnrollError]=useState("");
  const [enrolled,setEnrolled]=useState(false);
  const withdraw=useCallback(refused=>{
    const attempt=enrolling.current;
    enrolling.current=null;
    attempt?.abort();
    // Withdraw the visible agenda and notices before a history snapshot.
    flushSync(()=>{
      setResult(null);
      setBusy(false);
      setEnrolled(false);
      setEnrollError(attempt&&!refused?"Inscription non confirmée. Aucun nouvel envoi automatique.":"");
      if(refused){
        setNotice(null);
        setDenied(true);
      }
    });
  },[]);
  useLayoutEffect(()=>{
    if(denied)return;
    return watchAgentAgenda(path,next=>{
      if(!next||next.denied)return withdraw(!!next?.denied);
      if(next.page)lastCheck.current=next.page.checked_at;
      setResult({path,day,...next});
    },{minimumCheckedAt:lastCheck.current,day});
  },[path,day,denied,withdraw]);
  useLayoutEffect(()=>()=>{
    const attempt=enrolling.current;
    enrolling.current=null;
    attempt?.abort();
  },[]);
  function chooseDay(next,item=null){
    if(busy||(next!==null&&!validAssignmentDay(next)))return;
    if(item){
      if(!page?.updates.includes(item)||!noticeDays(item).includes(next))return;
      // Keep only the notice identity and previous navigation, never the
      // shift contents. Returning must load the original page afresh.
      setNotice({id:item.id,updated_at:item.updated_at,origin:notice?.origin??{day,draftDay,path}});
      heading.current?.focus();
    }else{
      setNotice(null);
    }
    setDraftDay(next??"");
    setDay(next);
    setPath([null]);
  }
  function returnToSchedule(){
    if(!notice||busy)return;
    const {origin}=notice;
    setNotice(null);
    setDay(origin.day);
    setDraftDay(origin.draftDay);
    setPath([...origin.path]);
    heading.current?.focus();
  }
  async function enroll() {
    if(enrolling.current||denied||!page||document.hidden)return;
    const owner=new AbortController();
    enrolling.current=owner;
    setBusy(true);setEnrollError("");setEnrolled(false);
    const outcome=await submitEnrollment({signal:owner.signal});
    if(enrolling.current!==owner)return;
    if(outcome==="denied"||document.hidden)return withdraw(outcome==="denied");
    enrolling.current=null;
    setBusy(false);
    if(outcome!=="confirmed"){
      setEnrollError("Inscription non confirmée. Aucun nouvel envoi automatique.");
      return;
    }
    setEnrolled(true);
    setPath([...path]);
  }
  if(denied)return <div className="assignment-panel">
    <h2>Mes affectations</h2>
    <p role="alert">Accès refusé. L’horaire et les avis sont masqués. Les actualisations sont suspendues.</p>
    <button className="button button-outline" type="button" onClick={()=>setDenied(false)}>
      Vérifier mon accès à l’horaire
    </button>
  </div>;
  return <div className="assignment-panel">
    <div className="supervision-head"><div><span className="section-kicker">COORDINATION</span><h2>Mes affectations</h2></div><button className="button button-outline button-small" type="button" disabled={busy||!page} onClick={enroll}>{busy?"Enregistrement…":enrolled?"Mettre à jour mon inscription":"M'inscrire aux affectations"}</button></div>
    <p className="muted">Horaires à l’heure de Montréal. Votre identité TAKATAK sert à rejoindre la liste de votre organisation. Seul un superviseur autorisé peut créer ou annuler une affectation.</p>
    {enrollError?<p role="alert" className="form-error">{enrollError}</p>:enrolled&&<p role="status" className="shift-message">Vous êtes inscrit à la liste d’affectation de votre organisation.</p>}
    {page&&<RecentChanges page={page} busy={busy} openNotice={(item,date)=>chooseDay(date,item)}/>}
    <h3 ref={heading} tabIndex={-1}>Mon horaire</h3>
    {shortcuts.length>0&&<nav className="shift-buttons" aria-label="Journées à Montréal">
      {shortcuts.map(({date,label})=><button type="button" key={date}
        className="button button-outline button-small" disabled={busy||date===day}
        aria-current={date===day?"date":undefined}
        onClick={()=>{heading.current?.focus();chooseDay(date);}}>
        <span>{label} · <time dateTime={date}>{date}</time></span>
      </button>)}
    </nav>}
    <form className="assignment-form" aria-label="Filtrer mon horaire"
      onSubmit={event=>{event.preventDefault();chooseDay(draftDay);}}>
      <label>Journée à Montréal
        <input type="date" min="0001-01-01" max="9999-12-31" required
          value={draftDay} onChange={event=>setDraftDay(event.target.value)}/>
      </label>
      <button className="button button-primary" type="submit" disabled={busy}>Afficher la journée</button>
      <button className="button button-outline" type="button" disabled={busy} onClick={()=>chooseDay(null)}>
        Toutes les dates disponibles
      </button>
    </form>
    <p role="status">{day?`Quarts du ${day} à Montréal, y compris les quarts commencés la veille qui se poursuivent ce jour-là.`
      :"Toutes les dates disponibles."} Les avis récents restent visibles quelle que soit la date choisie.</p>
    {page&&<p className="muted">Horaire vérifié le <time dateTime={page.checked_at}>{when(page.checked_at)}</time>.
      {" "}Les durées sont planifiées. La présence et les heures travaillées se vérifient au pointage.</p>}
    <nav aria-label="Pages de mes affectations" style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
      <button className="button button-outline button-small" type="button" disabled={busy||loading} onClick={()=>setPath([...path])}>Actualiser</button>
      {path.length>1&&<button className="button button-outline button-small" type="button" disabled={busy||loading} onClick={()=>setPath([null])}>Première page</button>}
      <button className="button button-outline button-small" type="button" disabled={busy||loading||path.length===1} onClick={()=>setPath(path.slice(0,-1))}>Page précédente</button>
      <span role="status" aria-atomic="true">{loading?"Chargement des affectations…":"Page "+path.length}</span>
      <button className="button button-outline button-small" type="button" disabled={busy||!page?.next_after} onClick={()=>setPath([...path,page.next_after])}>Page suivante</button>
    </nav>
    {current?.error&&<p role="alert" className="form-error">{current.error}</p>}
    {notice&&<section aria-label="Quart de l’avis sélectionné">
      {position&&<p role="status">
        {position==="here"&&"Le quart de cet avis est repéré sur cette page."}
        {position==="other"&&(path.length>1||page.next_after?
          "Le quart n’est pas sur cette page. Consultez les autres pages de la journée.":
          "Quart introuvable dans cette journée. Actualisez votre horaire.")}
        {position==="changed"&&"L’avis a changé. Consultez les changements récents pour retrouver le nouvel horaire."}
        {position==="missing"&&"Cet avis ne figure plus parmi les changements récents."}
      </p>}
      <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
        {position==="here"&&<button type="button" className="button button-primary button-small"
          onClick={()=>markedCard.current?.focus()}>Aller au quart de l’avis</button>}
        <button type="button" className="button button-outline button-small" disabled={busy} onClick={returnToSchedule}>
          Revenir à mon horaire précédent · Page {notice.origin.path.length}
        </button>
      </div>
    </section>}
    {(currentIndex>=0||nextIndex>=0)&&<nav aria-labelledby={prefix+"-jumps"}>
      <h4 id={prefix+"-jumps"} ref={jumpHeading} tabIndex={-1} style={{scrollMarginTop:"6rem"}}>
        Repères sur cette page à la dernière vérification
      </h4>
      <div className="shift-buttons">
        {[[currentIndex,"Aller au quart en cours"],[nextIndex,"Aller au prochain quart"]].map(([index,label])=>{
          if(index<0)return null;
          const item=page.assignments[index];
          const target=prefix+"-shift-"+index;
          return <button type="button" key={label} className="button button-outline button-small"
            aria-controls={target} aria-describedby={target+"-title "+target+"-site"}
            onClick={()=>document.getElementById(target)?.focus()}>
            <span>{label} · <time dateTime={item.starts_at}>{when(item.starts_at)}</time></span>
          </button>;
        })}
      </div>
    </nav>}
    <div className="assignment-list" aria-busy={loading}>
      {page?.assignments.map((item,index)=>{
        const marked=position==="here"&&notice.id===item.id;
        const plan=planned[index];
        const target=index===currentIndex||index===nextIndex;
        const cardId=prefix+"-shift-"+index;
        return <article key={item.id} id={cardId} ref={marked?markedCard:null} tabIndex={marked||target?-1:undefined}
          aria-labelledby={cardId+"-title"} aria-describedby={cardId+"-site "+cardId+"-time"}
          style={{scrollMarginTop:"6rem",borderColor:marked?"var(--lime)":undefined}}>
          <span className="section-kicker">{marked&&"QUART DE L’AVIS · "}{phases[plan?.phase]??"HORAIRE À VÉRIFIER"}</span>
          <h3 id={cardId+"-title"}>{item.title}</h3><p id={cardId+"-site"}>{item.site_label}</p>
          <p id={cardId+"-time"}><time dateTime={item.starts_at}>{when(item.starts_at)}</time> → <time dateTime={item.ends_at}>{when(item.ends_at)}</time></p>
          {plan?.totalMs!=null&&<p>Durée prévue · <strong>{formatPlannedDuration(plan.totalMs)}</strong>
            {plan.dayMs!==null&&plan.dayMs!==plan.totalMs&&<>
              {" "}dont <strong>{formatPlannedDuration(plan.dayMs)}</strong> le <time dateTime={day}>{day}</time> à Montréal
            </>}
          </p>}
          {target&&<button type="button" className="button button-outline button-small"
            onClick={()=>jumpHeading.current?.focus()}>Revenir aux repères de cette page</button>}
          {marked&&<button type="button" className="button button-outline button-small"
            disabled={busy} onClick={returnToSchedule}>Revenir à mon horaire précédent</button>}
        </article>;
      })}
      {page?.assignments.length===0&&<p className="muted">{day&&path.length===1?
        "Aucune affectation visible pour cette journée.":"Aucune affectation sur cette page."}</p>}
    </div>
  </div>;
}
