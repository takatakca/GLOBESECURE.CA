"use client";
import {useCallback,useLayoutEffect,useMemo,useRef,useState} from "react";
import {flushSync} from "react-dom";
import {patrolReportLimit,patrolHours,patrolReportPath} from "../../lib/patrol-period.mjs";
import {availablePatrolChoices,displayableReport,readPatrolJson,retirePatrolAccess,watchPatrolReads} from "../../lib/patrol-read.mjs";
import {preparePatrolCsv} from "../../lib/patrol-export.mjs";
import {clearPatrolPlace,overdueDuration,passageWindow,patrolLabels,patrolView,reportTime,selectPatrolPlaces,windowTime} from "../../lib/patrol-view.mjs";
const format=value=>new Date(value).toLocaleString("fr-CA",{dateStyle:"medium",timeStyle:"short"});
const hourLabel=new Intl.DateTimeFormat("fr-CA",{
  timeZone:"America/Toronto",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"shortOffset"
});
function PassageLimit({plan,checkedAt}){
  const limit=passageWindow(plan,checkedAt);
  if(!limit)return null;
  const deadline=<time dateTime={limit.until}>{windowTime(limit.until)}</time>;
  if(limit.state==="closed")return <p><strong>Fenêtre de passage fermée à la vérification.</strong>
    {" "}Aucun nouveau passage ne peut compter pour ce contrôle.
    {" "}{limit.exclusive?"Fin de l’affectation":"Fin de la tolérance"} · {deadline}</p>;
  return <p>
    {limit.state==="waiting"
      ?<>Début de la fenêtre le <time dateTime={limit.opens}>{windowTime(limit.opens)}</time>. </>
      :<strong>Fenêtre ouverte à la vérification. </strong>}
    {limit.exclusive?<>Passage requis avant la fin de l’affectation, le {deadline}.</>
      :<>Passage possible jusqu’au {deadline} inclus.</>}
  </p>;
}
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
function downloadReport({csv,filename}){
  const link=document.createElement("a");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  try{
    link.href=url;
    link.download=filename;
    document.body.appendChild(link);
    link.click();
  }finally{
    link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}

export default function PatrolScheduleManager(){
  const [snapshot,setSnapshot]=useState(null);
  const plans=snapshot?.plans??[];
  const [selection,setSelection]=useState({status:"all",page:1,order:"report",query:""});
  const searchField=useRef(null);
  const places=selectPatrolPlaces(plans,selection.query);
  const checkedAt=snapshot?.checked_at;
  const view=patrolView(places,selection.status,selection.page,selection.order,checkedAt);
  const listSummary=useRef(null);
  const currentReport=useRef(null);
  const lastVerified=useRef(null);
  const exportRequest=useRef(null);
  const [exporting,setExporting]=useState(false);
  const [exportNotice,setExportNotice]=useState("");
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
  const reader=useRef(null);
  const [denied,setDenied]=useState(false);
  const [choicesLoading,setChoicesLoading]=useState(true);
  const refresh=()=>reader.current?.refresh();
  const retireReport=useCallback(()=>{
    currentReport.current=null;
    exportRequest.current?.abort();
    exportRequest.current=null;
    setExporting(false);
    setExportNotice("");
    setSnapshot(null);
  },[]);
  const denyAccess=useCallback(()=>{
    retirePatrolAccess(reader,currentReport,exportRequest);
    flushSync(()=>{
      retireReport();
      setAssignments([]);setCheckpoints([]);setAssignment("");
      setFeedback("");setError("");setReportError("");setChoiceError("");
      setSelection(clearPatrolPlace);
      setDenied(true);
    });
  },[retireReport]);
  useLayoutEffect(()=>{
    if(denied)return;
    const read=(path,signal)=>readPatrolJson(path,signal,fetch,globalThis,denyAccess);
    async function choices(signal){
      const [a,c]=await Promise.all([
        read("/api/supervision/assignments",signal),
        read("/api/supervision/patrol",signal)
      ]);
      if(signal.aborted)return;
      setChoicesLoading(false);
      const selection=availablePatrolChoices(a.data?.assignments,c.data?.checkpoints);
      if(!selection){
        setAssignments([]);setCheckpoints([]);setAssignment("");
        setChoiceError(c.status===422?"Plus de 200 points de contrôle.":"Actualisez les choix de planification.");
        return;
      }
      const {available,points}=selection;
      setAssignments(available);
      setAssignment(previous=>available.some(x=>x.id===previous)?previous:"");
      setCheckpoints(points);
      setChoiceError("");
    }
    async function report(signal){
      const {status,data}=await read(patrolReportPath(period),signal);
      if(signal.aborted)return;
      setLoading(false);
      if(status===422){
        setReportError(patrolReportLimit(period));
      }else if(!displayableReport(data,period,lastVerified.current)){
        setReportError("Rapport indisponible, périmé ou hors période. Actualisez les états.");
      }else{
        lastVerified.current=data.checked_at;
        currentReport.current=data;
        setSelection(previous=>{
          const filtered=selectPatrolPlaces(data.plans,previous.query);
          const {page}=patrolView(filtered,previous.status,previous.page,previous.order,data.checked_at);
          return page===previous.page?previous:{...previous,page};
        });
        setSnapshot(data);
      }
    }
    function conceal(){
      retireReport();
      setLoading(true);setReportError("");
      setChoicesLoading(true);setChoiceError("");
    }
    reader.current=watchPatrolReads(signal=>{
      conceal();
      return Promise.all([choices(signal),report(signal)]);
    },()=>flushSync(()=>{
      conceal();
      setSelection(clearPatrolPlace);
      setAssignments([]);setCheckpoints([]);
    }));
    return ()=>retirePatrolAccess(reader,currentReport,exportRequest);
  },[period,retireReport,denied,denyAccess]);
  async function exportReport(){
    if(busy||loading||document.hidden||!snapshot||snapshot!==currentReport.current||exportRequest.current)return;
    const owner=new AbortController();
    exportRequest.current=owner;
    setExporting(true);
    setExportNotice("");
    try{
      const result=await preparePatrolCsv(snapshot,owner.signal,{
        minimumCheckedAt:lastVerified.current,
        onDenied:denyAccess,
        onVerified:instant=>{lastVerified.current=instant;}
      });
      if(owner.signal.aborted||exportRequest.current!==owner||currentReport.current!==snapshot||document.hidden)return;
      if(!result)throw new Error();
      if(result.changed||result.overflow){
        retireReport();
        setReportError(result.overflow?patrolReportLimit(period):
          "Les contrôles ont changé. Actualisez les états et vérifiez le rapport avant de l’exporter.");
        return;
      }
      downloadReport(result);
      setExportNotice("Téléchargement du rapport vérifié demandé.");
    }catch{
      if(exportRequest.current===owner){
        retireReport();
        setReportError("Export indisponible. Actualisez les états avant de réessayer.");
      }
    }finally{
      if(exportRequest.current===owner){
        exportRequest.current=null;
        setExporting(false);
      }
    }
  }
  function selectPeriod(next){
    setFeedback("");
    setError("");
    setSelection(previous=>({...previous,query:"",page:1}));
    if(!next&&!period){refresh();return;}
    reader.current?.dispose();
    retireReport();
    setLoading(true);setReportError("");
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
    if(busy||choicesLoading||exportRequest.current)return;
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
    if(busy||exportRequest.current||!window.confirm("Annuler ce passage de ronde futur ?"))return;
    setBusy(true);setError("");setFeedback("");
    try{
      const r=await fetch("/api/supervision/patrol/schedule",{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:"cancel"})});
      const json=await r.json();
      if(!r.ok)throw Error(json.error||"Annulation impossible.");
      await refresh();setFeedback("Planification annulée; journal conservé.");
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  if(denied)return <section className="assignment-panel" aria-label="Planification et suivi des rondes">
    <h2>Rondes prévues et passages manquants</h2>
    <p role="alert">Accès refusé. Le rapport et les choix de planification sont masqués.
      Les actualisations automatiques sont suspendues.</p>
    <button type="button" className="button button-outline" onClick={()=>{
      setFeedback("");setError("");setDenied(false);
    }}>Vérifier mon accès aux rondes</button>
  </section>;
  const current=assignments.find(x=>x.id===assignment);
  const eligible=current?checkpoints.filter(x=>x.site_id===current.site_id):[];
  function changePage(page){
    flushSync(()=>setSelection({...selection,page}));
    listSummary.current?.focus();
  }
  function showPriority(status,order){
    flushSync(()=>setSelection({...selection,status,page:1,order}));
    listSummary.current?.focus();
  }
  const {overdue:pending,reschedule:moved}=view.counts;
  const openCount=places.filter(plan=>passageWindow(plan,checkedAt)?.state==="open").length;
  return <section className="assignment-panel" aria-label="Planification et suivi des rondes">
    <span className="section-kicker">PLANIFICATION / CONTRÔLES</span><h2>Rondes prévues et passages manquants</h2>
    <p className="muted">Choisissez une affectation, un point de contrôle du même site et l'échéance prévue. Un point peut être exigé une seule fois par affectation. Les passages en retard sont calculés à chaque consultation, sans prétendre qu'une alerte externe a été envoyée.</p>
    {choiceError&&<p role="alert" className="form-error">Création indisponible. {choiceError}</p>}
    <form key={assignment||"none"} className="assignment-form" onSubmit={create}>
      <label>Affectation *<select name="assignmentId" required value={assignment} onChange={e=>setAssignment(e.target.value)}><option value="">Choisir le quart</option>{assignments.map(item=><option key={item.id} value={item.id}>{item.title} · {item.agent_sub} · {format(item.starts_at)}</option>)}</select></label>
      <label>Point du site *<select name="checkpointId" key={assignment} required defaultValue=""><option value="">Choisir le point</option>{eligible.map(item=><option value={item.id} key={item.id}>{item.label} · {item.site_name}</option>)}</select></label>
      <label>Passage prévu (heure locale) *<input type="datetime-local" name="dueAt" required /></label>
      <label>Tolérance après échéance (min)<input name="graceMinutes" type="number" min="5" max="120" step="1" defaultValue="15" required /></label>
      <button type="submit" className="button button-primary" disabled={busy||exporting||choicesLoading||!eligible.length}>{busy?"Enregistrement…":"Programmer le contrôle ↗"}</button>
      <button type="button" className="button button-outline" disabled={busy||loading} onClick={refresh}>Actualiser les états</button>
    </form>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {feedback&&<p role="status" className="shift-message">{feedback}</p>}
    <h3>Rapport par date prévue</h3>
    <p className="muted">Les deux dates sont incluses, à l’heure de Montréal. Les affectations terminées depuis plus de sept jours sont exclues. Le rapport et le CSV sont limités à 200 contrôles. Appliquez deux dates identiques pour choisir une heure.</p>
    <form key={period?.start??"all"} className="assignment-form" onSubmit={filter} aria-label="Période du rapport de rondes">
      <label>Du<input type="date" name="start" defaultValue={period?.start??""} required /></label>
      <label>Au<input type="date" name="end" defaultValue={period?.end??""} required /></label>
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
    {snapshot&&!loading&&!reportError&&<>
    <div className="assignment-form" role="search" aria-label="Lieux du rapport de rondes">
      <label>Rechercher un site ou un point de contrôle
        <input ref={searchField} type="search" autoComplete="off" spellCheck={false}
          value={selection.query} onChange={event=>setSelection({...selection,query:event.target.value,page:1})}
          placeholder="Nom du site ou du point"/>
      </label>
      <button type="button" className="button button-outline" disabled={!selection.query}
        onClick={()=>{setSelection(clearPatrolPlace);searchField.current?.focus();}}>Effacer la recherche</button>
    </div>
    <p role="status">
      {selection.query.trim()&&<>Lieux recherchés · {places.length} sur {plans.length} contrôles de la période. </>}
      <strong>{pending} contrôle{pending!==1?"s":""} en retard</strong>
      {moved>0&&<strong> et {moved} à replanifier</strong>}
      {" "}sur {places.length} {selection.query.trim()?"dans les résultats.":"pour la période."}
      {" "}Vérifié le <time dateTime={checkedAt}>{windowTime(checkedAt)}</time> à Montréal.
    </p>
    {view.counts.due>0&&<p>Fenêtres de passage ouvertes à la vérification · {openCount} sur {view.counts.due}
      {" "}dans « À effectuer ». Actualisez les états pour vérifier à nouveau.</p>}
    <div className="assignment-form">
      <label>État du contrôle
        <select value={selection.status} onChange={event=>setSelection({...selection,status:event.target.value,page:1,order:"report"})}>
          <option value="all">Tous les états ({view.counts.all})</option>
          {Object.entries(patrolLabels).map(([key,label])=>
            <option value={key} key={key}>{label} ({view.counts[key]})</option>)}
        </select>
      </label>
      {selection.status==="overdue"?<label>Ordre des retards
        <select value={selection.order} onChange={event=>setSelection({...selection,order:event.target.value,page:1})}>
          <option value="report">Ordre du rapport</option>
          <option value="longest">Retards les plus longs d’abord</option>
        </select>
      </label>:pending>0&&<button type="button" className="button button-outline"
        onClick={()=>showPriority("overdue","longest")}>Voir les retards les plus longs</button>}
      {selection.status==="due"?<label>Ordre des contrôles à effectuer
        <select value={selection.order} onChange={event=>setSelection({...selection,order:event.target.value,page:1})}>
          <option value="report">Ordre du rapport</option>
          <option value="closing">Fenêtres ouvertes qui se terminent en premier</option>
        </select>
      </label>:view.counts.due>0&&<button type="button" className="button button-outline"
        onClick={()=>showPriority("due","closing")}>Voir les fins de fenêtre les plus proches</button>}
      {view.pages>1&&<label>Page des contrôles
        <select value={view.page} onChange={event=>setSelection({...selection,page:Number(event.target.value)})}>
          {Array.from({length:view.pages},(_,i)=><option key={i} value={i+1}>{i+1} sur {view.pages}</option>)}
        </select>
      </label>}
    </div>
    <p className="muted">La recherche filtre uniquement cette vue. Le CSV inclut tous les lieux, états et pages de la période vérifiée, dans l’ordre du rapport.</p>
    <button type="button" className="button button-outline"
      disabled={busy||exporting} onClick={exportReport}>
      {exporting?"Vérification des contrôles…":`Exporter toute la période (CSV, ${plans.length})`}
    </button>
    {exportNotice&&<p role="status">{exportNotice}</p>}
    <p ref={listSummary} tabIndex={-1} role="status">
      {selection.order==="longest"&&view.total>0&&"Retards les plus longs d’abord · "}
      {selection.order==="closing"&&view.total>0&&"Fenêtres ouvertes d’abord, par heure de fin · "}
      {view.total>0?`${patrolLabels[selection.status]??"Tous les états"} · Contrôles ${view.first} à ${view.last} sur ${view.total} · Page ${view.page} sur ${view.pages}`
        :places.length?"Aucun contrôle dans cet état. Choisissez un autre état pour voir les autres contrôles."
        :plans.length?"Aucun site ou point de contrôle ne correspond. Modifiez ou effacez la recherche."
        :"Aucune ronde sur les dates demandées."}
    </p>
    <div className="assignment-list">
      {view.rows.map(p=><article key={p.id}>
        <span className="section-kicker">{patrolLabels[p.display_status]||"À vérifier"}</span>
        <h3>{p.checkpoint_label}</h3>
        <p>Site : {p.site_name}{p.assignment_matches!==false&&<> · Agent : {p.agent_sub}</>}</p>
        {p.assignment_matches===false&&<p>L’affectation a changé. Aucun agent ni passage n’est associé à ce contrôle.</p>}
        <p>Affectation : {p.assignment_title}</p>
        <p>Échéance du <time dateTime={p.due_at}>{reportTime(p.due_at)}</time> · Tolérance de {p.grace_minutes} min</p>
        <PassageLimit plan={p} checkedAt={checkedAt}/>
        {p.display_status==="overdue"&&<p><strong>Retard constaté après le délai de tolérance · {overdueDuration(p,checkedAt)}</strong></p>}
        {p.assignment_matches!==false&&p.visit_at&&<p>Passage attesté le <time dateTime={p.visit_at}>{reportTime(p.visit_at)}</time></p>}
        {p.status==="scheduled"&&new Date(p.due_at)>new Date()&&<button type="button" className="button button-outline button-small" disabled={busy||exporting} onClick={()=>cancel(p.id)}>Annuler la planification</button>}
      </article>)}
    </div>
    {view.pages>1&&<nav className="assignment-form" aria-label="Pages des contrôles de ronde">
      <button className="button button-outline" type="button" disabled={view.page===1}
        onClick={()=>changePage(view.page-1)}>Page précédente</button>
      <button className="button button-outline" type="button" disabled={view.page===view.pages}
        onClick={()=>changePage(view.page+1)}>Page suivante</button>
    </nav>}
    </>}
  </section>;
}
