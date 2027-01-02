"use client";
import RequestPages,{RequestTimeline,useRequestPages} from "../RequestPages";
import {formatServiceTime} from "../../lib/service-day.mjs";
import {serviceLabels} from "../../lib/client-requests.mjs";
const status={submitted:"À prendre en charge",acknowledged:"En traitement",closed:"Clôturée"};
export default function SupervisorRequests(){
  const queue=useRequestPages("/api/supervision/requests");
  function transition(id,action){
    queue.save("PATCH",{id,action},action==="close"?"Demande clôturée.":"Demande prise en charge.");
  }
  return <section className="assignment-panel" aria-label="Traitement des demandes clients">
    <span className="section-kicker">SUIVI DES CLIENTS</span><h2>Demandes de service reçues</h2>
    <p className="muted">Ces messages ne doivent pas contenir de codes d'accès ni de plans sensibles. Le superviseur traite uniquement les demandes de son organisation.</p>
    <RequestPages queue={queue} labels={status}>
      {item=><article key={item.id}><span className="section-kicker">{status[item.status]||item.status}</span><h3>{item.title}</h3>
        <p>{serviceLabels[item.service]} · <time dateTime={item.created_at}>{formatServiceTime(item.created_at)}</time></p>
        <p>Demande de {item.author_sub}</p><p>{item.description}</p>
        <RequestTimeline item={item} />
        {item.status==="submitted"&&<button type="button" className="button button-outline button-small" disabled={queue.writing||queue.checking||!queue.ready} onClick={()=>transition(item.id,"acknowledge")}>Prendre en charge</button>}
        {item.status==="acknowledged"&&<button type="button" className="button button-outline button-small" disabled={queue.writing||queue.checking||!queue.ready} onClick={()=>transition(item.id,"close")}>Clôturer</button>}
      </article>}
    </RequestPages>
  </section>;
}
