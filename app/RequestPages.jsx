"use client";
import {useEffect,useId,useRef,useState} from "react";
import {createServiceSubmission} from "../lib/service-submission.mjs";
import {serviceMilestones} from "../lib/client-requests.mjs";

const first=(status="")=>({status,path:[null]});
const button="button button-outline button-small";

export function useRequestPages(endpoint){
  const [query,setQuery]=useState(()=>first());
  const [result,setResult]=useState(null);
  const [writing,setWriting]=useState(false);
  const [notice,setNotice]=useState(null);
  const [submit]=useState(()=>endpoint==="/api/client/requests"?createServiceSubmission():null);
  const sending=useRef(false);
  // Each read, including a refresh of the same page, has a distinct identity.
  const current=result?.query===query?result:null;
  useEffect(()=>{
    const controller=new AbortController();
    // A stalled list refresh must not strand an unconfirmed submission.
    const timer=submit?window.setTimeout(()=>{
      controller.abort();
      setResult({query,error:"La liste tarde à répondre. Actualisez-la avant de réessayer."});
    },30000):null;
    const params=new URLSearchParams({timeline:"1"});
    if(query.status)params.set("status",query.status);
    const after=query.path.at(-1);
    if(after)params.set("after",after);
    fetch(endpoint+"?"+params,{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        const data=await response.json();
        if(controller.signal.aborted)return;
        if(!response.ok||!Array.isArray(data?.requests)){
          setResult({query,error:data?.error||"Demandes indisponibles."});
        }else setResult({query,page:data});
      }).catch(()=>{
        if(!controller.signal.aborted)setResult({query,error:"Impossible de charger les demandes. Actualisez la liste."});
      }).finally(()=>window.clearTimeout(timer));
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[endpoint,query,submit]);

  async function save(method,body,message){
    if(sending.current||!current)return false;
    sending.current=true;setWriting(true);setNotice(null);
    try{
      if(method==="POST"){
        const receipt=await submit(body);
        if(!receipt.confirmed){
          setNotice(receipt);
          return false;
        }
        setNotice({message:receipt.replayed?"Demande déjà enregistrée. Aucun doublon créé.":message});
        return true;
      }
      const response=await fetch(endpoint,{method,credentials:"same-origin",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await response.json();
      if(!response.ok){
        setNotice({error:data?.error||"Enregistrement impossible."});
        return false;
      }
      if(!data?.request?.id)throw Error();
      setNotice({message});
      return true;
    }catch{
      setNotice({error:"Enregistrement non confirmé. Vérifiez la liste avant de réessayer."});
      return false;
    }finally{
      // A receipt is independent of the subsequent GET. Never replay a write.
      setQuery(method==="POST"?first():{...query});
      sending.current=false;setWriting(false);
    }
  }

  function navigate(next){
    if(sending.current)return;
    setQuery(next);
  }
  function prepareAnother(){
    if(sending.current||!submit||!notice?.needsChoice)return;
    submit.prepareAnother();
    setNotice({message:"Vous pouvez modifier le formulaire. Le prochain envoi créera une nouvelle demande."});
  }
  return {query,current,writing,notice,navigate,save,prepareAnother};
}

const localTime=new Intl.DateTimeFormat("fr-CA",{
  year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short"
});

export function RequestTimeline({item}){
  return <details className="request-timeline">
    <summary aria-label={"Étapes de la demande — "+item.title}>Étapes de la demande</summary>
    <ol>
      {serviceMilestones(item).map(({label,at})=><li key={label}>
        <strong>{label}</strong>
        {at?<time dateTime={at}>{localTime.format(new Date(at))}</time>:<span>Date non consignée</span>}
      </li>)}
    </ol>
  </details>;
}

export default function RequestPages({queue,labels,children}){
  const {query,current,writing,notice,navigate}=queue;
  const {status,path}=query;
  const page=current?.page;
  const listId=useId();
  const busy=writing||!current;
  return <>
    {notice?.message&&<p role="status" className="shift-message">{notice.message}</p>}
    {notice?.error&&<p role="alert" className="form-error">{notice.error}</p>}
    {notice?.needsChoice&&<button type="button" className={button} disabled={busy}
      onClick={queue.prepareAnother}>J’ai vérifié la liste. Préparer une autre demande sans l’envoyer</button>}
    <div className="assignment-form">
      <label>Filtrer les demandes par statut
        <select value={status} disabled={writing} aria-controls={listId} onChange={e=>navigate(first(e.target.value))}>
          <option value="">Tous les statuts</option>
          {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button className={button} type="button" disabled={busy} aria-controls={listId} onClick={()=>navigate({...query})}>Actualiser</button>
    </div>
    <nav aria-label="Pages des demandes" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:12,marginTop:20}}>
      <button type="button" className={button} disabled={busy||path.length===1} onClick={()=>navigate(first(status))}>Première page</button>
      <button type="button" className={button} disabled={busy||path.length===1} onClick={()=>navigate({status,path:path.slice(0,-1)})}>Page précédente</button>
      <span role="status" aria-atomic="true">{!current?"Chargement des demandes…":"Page "+path.length}</span>
      <button type="button" className={button} disabled={busy||!page?.next_after} onClick={()=>navigate({status,path:[...path,page.next_after]})}>Page suivante</button>
    </nav>
    {current?.error&&<p role="alert" className="form-error">{current.error}</p>}
    <div id={listId} className="assignment-list" aria-busy={busy}>
      {page?.requests.map(children)}
      {page?.requests.length===0&&<p className="muted">Aucune demande à afficher sur cette page.</p>}
    </div>
  </>;
}
