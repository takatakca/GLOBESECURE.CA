"use client";
import {useId,useLayoutEffect,useRef,useState} from "react";
import RequestPages,{RequestTimeline,useRequestPages} from "../RequestPages";
import {formatServiceTime} from "../../lib/service-day.mjs";
import {serviceLabels} from "../../lib/client-requests.mjs";
import {beginServiceReview,serviceAuthorLabel} from "../../lib/service-review.mjs";
import styles from "./service-review.module.css";
const status={submitted:"À prendre en charge",acknowledged:"En traitement",closed:"Clôturée"};

function ReviewDialog({review,queue,setReview}){
  const dialog=useRef(null);
  const heading=useId();
  const {signal,item,action}=review;
  const closing=action==="close";
  const available=queue.ready&&!queue.writing&&!queue.checking&&queue.current?.signal===signal;
  useLayoutEffect(()=>{
    const node=dialog.current;
    function retire(){
      review.discard();
      node.close();
      setReview(previous=>previous===review?null:previous);
    }
    if(!available||signal.aborted||document.hidden){
      retire();
      return;
    }
    signal.addEventListener("abort",retire,{once:true});
    node.showModal();
    return ()=>{
      signal.removeEventListener("abort",retire);
      node.close();
    };
  },[available,review,setReview,signal]);

  function finish(confirm){
    const decision=confirm&&dialog.current?.open&&available&&!document.hidden
      ?review.confirm(queue.query,queue.current):null;
    review.discard();
    dialog.current?.close();
    setReview(null);
    if(decision)queue.save("PATCH",decision,closing?"Demande clôturée.":"Demande prise en charge.");
  }
  return <dialog ref={dialog} className={styles.review} aria-labelledby={heading}
    onCancel={event=>{event.preventDefault();finish(false);}}>
    <h3 id={heading}>{closing?"Clôturer cette demande ?":"Prendre en charge cette demande ?"}</h3>
    <p><strong><bdi>{item.title}</bdi></strong></p>
    <p>{serviceLabels[item.service]} · <time dateTime={item.created_at}>{formatServiceTime(item.created_at)}</time></p>
    <p>Référence · <code>{item.id}</code></p>
    <p>Auteur · <bdi dir="ltr">{serviceAuthorLabel(item.author_sub)}</bdi></p>
    <p>État actuel · {status[item.status]}<br/>Après confirmation · <strong>{closing?status.closed:status.acknowledged}</strong></p>
    <div className={styles.actions}>
      <button type="button" className="button button-outline" onClick={()=>finish(false)}>Revenir sans modifier</button>
      <button type="button" className="button button-primary" disabled={!available} onClick={()=>finish(true)}>
        {closing?"Confirmer la clôture":"Confirmer la prise en charge"}
      </button>
    </div>
  </dialog>;
}

export default function SupervisorRequests({view}){
  const queue=useRequestPages("/api/supervision/requests",view);
  const [review,setReview]=useState(null);
  const [unsupported,setUnsupported]=useState(false);
  const locked=queue.writing||queue.checking||!queue.ready;
  function inspect(item){
    if(review||locked||document.hidden)return;
    if(typeof window.HTMLDialogElement?.prototype.showModal!=="function"){
      setUnsupported(true);
      return;
    }
    setReview(beginServiceReview(queue.query,queue.current,item));
  }
  return <section className="assignment-panel" aria-label="Traitement des demandes clients">
    <span className="section-kicker">SUIVI DES CLIENTS</span><h2>Demandes de service reçues</h2>
    <p className="muted">Ces messages ne doivent pas contenir de codes d'accès ni de plans sensibles. Le superviseur traite uniquement les demandes de son organisation.</p>
    {unsupported&&<p role="alert">Utilisez un navigateur compatible avec la fenêtre de confirmation.</p>}
    <RequestPages queue={queue} labels={status}>
      {item=><article key={item.id} tabIndex={-1} data-request-id={item.id}><span className="section-kicker">{status[item.status]||item.status}</span><h3><bdi>{item.title}</bdi></h3>
        <p>Référence · <code dir="ltr">{item.id}</code></p>
        <p>{serviceLabels[item.service]} · <time dateTime={item.created_at}>{formatServiceTime(item.created_at)}</time></p>
        <p>Demande de <bdi dir="ltr">{serviceAuthorLabel(item.author_sub)}</bdi></p><p>{item.description}</p>
        <RequestTimeline item={item} />
        {!unsupported&&item.status!=="closed"&&<button type="button" className="button button-outline button-small"
          aria-haspopup="dialog" disabled={locked} onClick={()=>inspect(item)}>
          {item.status==="submitted"?"Prendre en charge":"Clôturer"}
        </button>}
      </article>}
    </RequestPages>
    {review&&<ReviewDialog review={review} queue={queue} setReview={setReview}/>}
  </section>;
}
