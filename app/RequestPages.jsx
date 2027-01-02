"use client";
import {useEffect,useId,useRef,useState} from "react";
import {createServiceSubmission,saveServiceDecision} from "../lib/service-submission.mjs";
import {serviceLabels,serviceMilestones} from "../lib/client-requests.mjs";
import {formatServiceTime,validServiceDay} from "../lib/service-day.mjs";
import {canActOnServicePage,canPrepareAnother} from "../lib/service-page.mjs";
import {watchServicePage} from "../lib/service-visibility.mjs";

const first=(status="",service="",day="")=>({status,service,day,path:[null]});
const button="button button-outline button-small";

export function useRequestPages(endpoint){
  const [query,setQuery]=useState(()=>first());
  const [result,setResult]=useState(null);
  const [writing,setWriting]=useState(false);
  const [checking,setChecking]=useState(false);
  const [notice,setNotice]=useState(null);
  const [submit]=useState(()=>endpoint==="/api/client/requests"?createServiceSubmission():null);
  const sending=useRef(null);
  const readingReceipt=useRef(null);
  useEffect(()=>{
    const interrupt=()=>sending.current?.abort();
    window.addEventListener("pagehide",interrupt);
    return ()=>{
      window.removeEventListener("pagehide",interrupt);
      interrupt();
      sending.current=null;
      readingReceipt.current=null;
    };
  },[]);
  // Each read, including a refresh of the same page, has a distinct identity.
  const current=result?.query===query&&!result.signal.aborted?result:null;
  const ready=canActOnServicePage(query,current);
  useEffect(()=>watchServicePage(endpoint,query,setResult),[endpoint,query]);

  async function save(method,body,message){
    if(sending.current||readingReceipt.current||document.hidden||!canActOnServicePage(query,current))return false;
    if(method!==(submit?"POST":"PATCH"))return false;
    const controller=new AbortController();
    sending.current=controller;setWriting(true);setNotice(null);
    try{
      const options={signal:controller.signal};
      const receipt=submit?await submit(body,options)
        :await saveServiceDecision(body,current.page?.requests,options);
      if(sending.current!==controller)return false;
      if(!receipt.confirmed){
        setNotice(receipt);
        return false;
      }
      setNotice({message:receipt.replayed?"Demande déjà enregistrée. Aucun doublon créé.":message});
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
    setQuery(next);
  }
  async function checkReceipt(){
    if(sending.current||readingReceipt.current||document.hidden||!submit||!notice?.needsChoice||
       notice.received||!canActOnServicePage(query,current))return;
    const signal=current.signal;
    readingReceipt.current=signal;
    setChecking(true);
    try{
      const receipt=await submit.checkReceipt({signal});
      if(!receipt||signal.aborted||readingReceipt.current!==signal)return;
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
  return {query,current,ready,writing,checking,checkReceipt,notice,navigate,save,prepareAnother};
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

export default function RequestPages({queue,labels,children}){
  const {query,current,writing,checking,notice,navigate}=queue;
  const {status,service,day,path}=query;
  const page=current?.page;
  const listId=useId();
  const busy=writing||checking||!current;
  return <>
    {notice?.message&&<p role="status" className="shift-message">{notice.message}</p>}
    {notice?.error&&<p role="alert" className="form-error">{notice.error}</p>}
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
    <div id={listId} className="assignment-list" aria-busy={busy}>
      {page?.requests.map(children)}
      {page?.requests.length===0&&<p className="muted">{path.length===1&&(status||service||day)
        ?"Aucune demande ne correspond aux filtres choisis.":"Aucune demande à afficher sur cette page."}</p>}
    </div>
  </>;
}
