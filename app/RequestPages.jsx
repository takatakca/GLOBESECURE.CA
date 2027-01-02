"use client";
import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import {flushSync} from "react-dom";
import {decisionFollowUp} from "../lib/service-follow-up.mjs";
import {createServiceSubmission,readDecisionState,saveServiceDecision} from "../lib/service-submission.mjs";
import {serviceLabels,serviceMilestones} from "../lib/client-requests.mjs";
import {formatServiceTime,validServiceDay} from "../lib/service-day.mjs";
import {canActOnServicePage,canPrepareAnother} from "../lib/service-page.mjs";
import {watchServicePage} from "../lib/service-visibility.mjs";
import {serviceViewFetch,supervisorViewFetch} from "../lib/service-view-fetch.mjs";
import {clientReceiptCard,findServiceCards} from "../lib/service-finder.mjs";
import styles from "./service-finder.module.css";

const first=(status="",service="",day="")=>({status,service,day,path:[null]});
const button="button button-outline button-small";

export function useRequestPages(endpoint,view){
  const [query,setQuery]=useState(()=>first());
  const [result,setResult]=useState(null);
  const [writing,setWriting]=useState(false);
  const [checking,setChecking]=useState(false);
  const [notice,setNotice]=useState(null);
  const [denied,setDenied]=useState(false);
  const [clientLocked,setClientLocked]=useState(false);
  // Each panel is keyed by its server view. A new page cannot inherit
  // the previous actor's draft, decision or pending receipt.
  const client=endpoint==="/api/client/requests";
  const [request]=useState(()=>client?serviceViewFetch(view):supervisorViewFetch(view));
  const [submit]=useState(()=>client?createServiceSubmission(request):null);
  const sending=useRef(null);
  const readingReceipt=useRef(null);
  useEffect(()=>{
    const interrupt=()=>sending.current?.abort();
    window.addEventListener("pagehide",interrupt);
    return ()=>{
      window.removeEventListener("pagehide",interrupt);
      sending.current?.abort();
      sending.current=null;
      readingReceipt.current=null;
    };
  },[]);
  // Each read, including a refresh of the same page, has a distinct identity.
  const current=denied?{denied:true,error:"Accès aux demandes refusé. Actualisez la liste pour vérifier vos droits."}
    :result?.query===query&&!result.signal.aborted?result:null;
  const pendingDecision=!submit&&!!notice?.lookup;
  const ready=!pendingDecision&&canActOnServicePage(query,current);
  const followUp=pendingDecision?decisionFollowUp(query,current,notice):null;
  const revoke=useCallback(()=>{
    // A queue read on return to a tab can outpace a pending PATCH. A
    // late receipt must not recreate a lookup after the denial.
    sending.current?.abort();
    sending.current=null;
    readingReceipt.current=null;
    flushSync(()=>{
      setWriting(false);
      setChecking(false);
      setDenied(true);
      setNotice(null);
      setResult(null);
      setQuery(first());
      if(submit)setClientLocked(true);
    });
  },[submit]);
  useLayoutEffect(()=>{
    if(denied)return;
    return watchServicePage(endpoint,query,value=>{
      if(!value){
        // Only the watcher's external visibility and history events retire
        // the displayed page. Drop the comparison before it can be cached.
        flushSync(()=>{
          setResult(null);
          setNotice(previous=>previous?.observed?{lookup:previous.lookup}:previous);
        });
      }else if(value.denied)revoke();
      else{
        if(submit&&canActOnServicePage(query,value))setClientLocked(false);
        setResult(value);
      }
    },{request});
  },[endpoint,query,denied,submit,revoke,request]);

  async function save(method,body,message){
    if(sending.current||readingReceipt.current||document.hidden||!ready||!canActOnServicePage(query,current))return false;
    if(method!==(submit?"POST":"PATCH"))return false;
    const controller=new AbortController();
    sending.current=controller;setWriting(true);setNotice(null);
    try{
      const options={signal:controller.signal,request};
      const receipt=submit?await submit(body,options)
        :await saveServiceDecision(body,current.page?.requests,options);
      if(sending.current!==controller)return false;
      if(receipt.denied){
        revoke();
        return false;
      }
      if(!receipt.confirmed){
        setNotice(receipt);
        return false;
      }
      setNotice({message:receipt.replayed?"Demande déjà enregistrée. Aucun doublon créé.":message,
        ...(submit?{card:receipt.card}:{})});
      return true;
    }catch{
      if(sending.current===controller)setNotice({error:"Enregistrement non confirmé. Vérifiez la liste avant de réessayer."});
      return false;
    }finally{
      // A receipt is independent of the subsequent GET. Never replay a write.
      if(sending.current===controller){
        setQuery(method==="POST"?first():{...query});
        sending.current=null;setWriting(false);
      }
    }
  }

  function navigate(next){
    if(sending.current||readingReceipt.current)return;
    // The locked panel keeps this choice hidden until a valid page arrives.
    if(clientLocked)setNotice(submit.recovery());
    setDenied(false);
    if(notice?.observed)setNotice({lookup:notice.lookup});
    setQuery(next);
  }
  function finishFollowUp(){
    if(!pendingDecision||sending.current||readingReceipt.current||document.hidden||
        !current||current.denied||current.signal.aborted)return;
    setNotice({message:"Suivi terminé. Aucune décision renvoyée."});
  }
  async function checkReceipt(){
    if(sending.current||readingReceipt.current||document.hidden||!current||current.denied||current.signal.aborted)return;
    // A supervisor may still check a decision when the page cursor expired.
    // A new write continues to require a usable, current page.
    if(submit?(!notice?.needsChoice||notice.received||!canActOnServicePage(query,current)):!followUp)return;
    const signal=current.signal;
    readingReceipt.current=signal;
    setChecking(true);
    try{
      if(!submit){
        const {lookup}=notice;
        const observed=await readDecisionState(lookup,{signal,request});
        if(signal.aborted||readingReceipt.current!==signal||document.hidden)return;
        if(observed?.denied){
          revoke();
          return;
        }
        if(!observed){
          setNotice({lookup,error:"État indisponible. Vous pouvez le vérifier de nouveau sans renvoyer la décision."});
          return;
        }
        setNotice({lookup,observed});
        setQuery({...query});
        return;
      }
      const receipt=await submit.checkReceipt({signal});
      if(!receipt||signal.aborted||readingReceipt.current!==signal)return;
      if(receipt.denied){
        revoke();
        return;
      }
      setNotice(receipt);
      if(receipt.received)setQuery(first());
    }finally{
      if(readingReceipt.current===signal){
        readingReceipt.current=null;
        setChecking(false);
      }
    }
  }
  function prepareAnother(){
    if(sending.current||readingReceipt.current||document.hidden||!submit||!notice?.needsChoice||!canPrepareAnother(query,current))return;
    submit.prepareAnother();
    setNotice({message:"Vous pouvez modifier le formulaire. Le prochain envoi créera une nouvelle demande."});
  }
  return {query,current,clientLocked,ready,writing,checking,checkReceipt,notice,navigate,save,prepareAnother,followUp,finishFollowUp};
}

const comparisonText={
  matches:"L’état relevé correspond à l’état attendu.",
  advanced:"La demande a déjà atteint une étape ultérieure.",
  different:"L’état relevé diffère de l’état attendu.",
  changed:"La fiche a changé entre la vérification et la relecture de la liste. Vérifiez de nouveau avant de poursuivre.",
  appeared:"La fiche apparaît dans la liste après une première recherche sans résultat. Vérifiez de nouveau son état."
};

function DecisionResult({followUp,labels}){
  const {comparison,status,updatedAt}=followUp;
  if(comparison==="inconsistent")return <p role="alert" className="form-error">
    Les deux lectures se contredisent. Impossible de déterminer l’état actuel. Vérifiez de nouveau sans renvoyer la décision.
  </p>;
  const refreshed=comparison==="changed"||comparison==="appeared";
  return <p role="status" className="shift-message">
    {comparison==="missing"?"Demande introuvable lors de la vérification.":<>
      {refreshed?"État dans la liste relue":"État relevé"} · {labels[status]} · Mise à jour le{" "}
      <time dateTime={updatedAt}>{formatServiceTime(updatedAt)}</time>. {comparisonText[comparison]}
    </>} Cette consultation ne confirme pas qui a effectué la dernière action.
  </p>;
}

function DecisionNotice({queue,labels,busy}){
  const {followUp,checking,notice}=queue;
  const heading=useRef(null);
  useLayoutEffect(()=>{
    if(!document.hidden)heading.current?.focus();
  },[]);
  return <section aria-label="Suivi de la décision">
    <h3 tabIndex={-1} ref={heading}>Décision à vérifier</h3>
    <p>Vérifiez l’état de la demande ou terminez ce suivi avant de prendre une autre décision.</p>
    {followUp&&<>
      {followUp.reference&&<p>Référence · <code style={{overflowWrap:"anywhere"}}>{followUp.reference}</code></p>}
      <p>État attendu · {labels[followUp.target]}</p>
      {!checking&&followUp.comparison&&<DecisionResult followUp={followUp} labels={labels}/>}
    </>}
    <div style={{display:"flex",flexWrap:"wrap",gap:12,marginBlock:16}}>
      <button type="button" className={button} disabled={busy||!followUp} onClick={queue.checkReceipt}>
        {checking?"Vérification en cours…":notice.lookup.action==="close"
          ?"Vérifier l’état sans renvoyer la clôture":"Vérifier l’état sans renvoyer la prise en charge"}
      </button>
      <button type="button" className={button} disabled={busy} onClick={queue.finishFollowUp}>
        Terminer le suivi sans renvoyer
      </button>
    </div>
  </section>;
}

export function RequestTimeline({item}){
  return <details className="request-timeline">
    <summary aria-label={"Étapes de la demande — "+item.title}>Étapes de la demande</summary>
    <ol>
      {serviceMilestones(item).map(({label,at})=><li key={label}>
        <strong>{label}</strong>
        {at?<time dateTime={at}>{formatServiceTime(at)}</time>:<span>Date non consignée</span>}
      </li>)}
    </ol>
  </details>;
}

function focusCard(list,current,index,id){
  if(document.hidden||current?.signal?.aborted!==false||current.page?.requests[index]?.id!==id)return;
  const card=list.current?.children[index];
  if(card?.dataset.requestId===id)card.focus();
}

function ReceiptCard({marker,current,query,list,labels,busy}){
  const match=clientReceiptCard(marker,query,current);
  if(!match)return null;
  function locate(){
    if(busy)return;
    const fresh=clientReceiptCard(marker,query,current);
    if(fresh?.index===match.index&&fresh.id===match.id)focusCard(list,current,fresh.index,fresh.id);
  }
  return <section aria-label="Demande du reçu" className={styles.receipt}>
    <p>Référence · <code dir="ltr">{match.id}</code></p>
    <p>État dans la liste · {labels[match.status]} · Mise à jour le{" "}
      <time dateTime={match.updatedAt}>{formatServiceTime(match.updatedAt)}</time></p>
    <button type="button" className={button} disabled={busy} onClick={locate}>Voir la demande du reçu</button>
  </section>;
}

function RequestFinder({current,list,field,busy}){
  const [text,setText]=useState("");
  const [choice,setChoice]=useState(null);
  const rows=current.page.requests;
  const matches=findServiceCards(rows,text);
  const target=matches?.includes(choice)?choice:matches?.[0];
  function jump(event){
    event.preventDefault();
    if(busy||document.hidden||current.signal.aborted||target===undefined)return;
    focusCard(list,current,target,rows[target].id);
  }
  return <form className={styles.finder} role="search" aria-label="Retrouver une demande sur cette page" onSubmit={jump}>
    <label>Objet ou référence complète
      <input type="search" ref={field} maxLength={280} autoComplete="off" spellCheck={false}
        disabled={busy} value={text} onChange={event=>{setText(event.target.value);setChoice(null);}}/>
    </label>
    {!!matches?.length&&<label>Demande à consulter
      <select disabled={busy} value={target} onChange={event=>setChoice(Number(event.target.value))}>
        {matches.map(index=><option key={rows[index].id} value={index}>
          {index+1} · {rows[index].title} · {rows[index].id}
        </option>)}
      </select>
    </label>}
    <button type="submit" className={button} disabled={busy||target===undefined}>Aller à la fiche</button>
    {target!==undefined&&<p>Référence sélectionnée · <code dir="ltr" style={{overflowWrap:"anywhere"}}>{rows[target].id}</code></p>}
    <p role="status" aria-atomic="true">
      {!matches?"Recherche indisponible. Actualisez la liste.":!text.trim()?"La recherche porte sur cette page uniquement."
        :!matches.length?"Aucune demande correspondante sur cette page."
        :matches.length+(matches.length===1?" fiche trouvée":" fiches trouvées")+" sur cette page. Sur la fiche, Échap revient à la recherche."}
    </p>
  </form>;
}

export default function RequestPages({queue,labels,children}){
  const {query,current,writing,checking,notice,navigate}=queue;
  const {status,service,day,path}=query;
  const page=current?.page;
  const listId=useId();
  const list=useRef(null);
  const field=useRef(null);
  const busy=writing||checking||!current;
  if(queue.clientLocked)return <>
    <p role="alert" className="form-error">{current?.error??"Vérification de vos droits en cours…"}</p>
    <button type="button" className={button} disabled={busy} onClick={()=>navigate(first())}>
      Actualiser la liste sans envoyer de demande
    </button>
  </>;
  return <>
    {notice?.message&&<p role="status" className="shift-message">{notice.message}</p>}
    {notice?.card&&<ReceiptCard marker={notice.card} current={current} query={query} list={list} labels={labels} busy={busy}/>}
    {notice?.error&&<p role="alert" className="form-error">{notice.error}</p>}
    {notice?.lookup&&<DecisionNotice queue={queue} labels={labels} busy={busy}/>}
    {notice?.needsChoice&&!notice.received&&<button type="button" className={button}
      disabled={busy||!queue.ready} onClick={queue.checkReceipt}>
      {checking?"Vérification du reçu…":"Vérifier le reçu sans renvoyer"}
    </button>}
    {notice?.needsChoice&&current&&(canPrepareAnother(query,current)
      ? <button type="button" className={button} disabled={busy}
          onClick={queue.prepareAnother}>J’ai vérifié la liste. Préparer une autre demande sans l’envoyer</button>
      : <button type="button" className={button} disabled={busy} aria-controls={listId}
          onClick={()=>navigate(first())}>Vérifier les dernières demandes sans filtre</button>)}
    <div className="assignment-form">
      <label>Filtrer les demandes par statut
        <select value={status} disabled={writing||checking} aria-controls={listId} onChange={e=>navigate(first(e.target.value,service,day))}>
          <option value="">Tous les statuts</option>
          {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Filtrer les demandes par service
        <select value={service} disabled={writing||checking} aria-controls={listId} onChange={e=>navigate(first(status,e.target.value,day))}>
          <option value="">Tous les services</option>
          {Object.entries(serviceLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Jour de réception à Montréal
        <input type="date" value={day} min="0001-01-01" max="9999-12-31" disabled={writing||checking}
          aria-controls={listId} onChange={e=>{
            const {value,validity}=e.currentTarget;
            if(validity.valid&&(!value||validServiceDay(value)))navigate(first(status,service,value));
          }}/>
      </label>
      <button className={button} type="button" disabled={busy} aria-controls={listId} onClick={()=>navigate({...query})}>Actualiser</button>
      {(status||service||day)&&<button className={button} type="button" disabled={writing||checking} aria-controls={listId}
        onClick={()=>navigate(first())}>Effacer les filtres</button>}
    </div>
    <nav aria-label="Pages des demandes" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:12,marginTop:20}}>
      <button type="button" className={button} disabled={busy||path.length===1} onClick={()=>navigate(first(status,service,day))}>Première page</button>
      <button type="button" className={button} disabled={busy||path.length===1} onClick={()=>navigate({...query,path:path.slice(0,-1)})}>Page précédente</button>
      <span role="status" aria-atomic="true">{!current?"Chargement des demandes…":"Page "+path.length}
        {page&&" · "+page.requests.length+" sur cette page"}</span>
      <button type="button" className={button} disabled={busy||!page?.next_after} onClick={()=>navigate({...query,path:[...path,page.next_after]})}>Page suivante</button>
    </nav>
    {current?.error&&<p role="alert" className="form-error">{current.error}</p>}
    {!!page?.requests.length&&<RequestFinder current={current} busy={busy} list={list} field={field}/>}
    <div id={listId} ref={list} className={"assignment-list "+styles.list} aria-busy={busy}
      onKeyDown={event=>{
        if(event.key==="Escape"&&event.target.matches("article[data-request-id]")&&!document.hidden)field.current?.focus();
      }}>
      {page?.requests.map(children)}
      {page?.requests.length===0&&<p className="muted">{path.length===1&&(status||service||day)
        ?"Aucune demande ne correspond aux filtres choisis.":"Aucune demande à afficher sur cette page."}</p>}
    </div>
  </>;
}
