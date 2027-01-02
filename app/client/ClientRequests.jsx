"use client";
import {useId,useState} from "react";
import RequestPages,{RequestTimeline,useRequestPages} from "../RequestPages";
import {formatServiceTime} from "../../lib/service-day.mjs";
import {requestTextIssue,requestTextLimits,serviceLabels} from "../../lib/client-requests.mjs";
const opts=Object.entries(serviceLabels);
const labels={submitted:"Reçue",acknowledged:"En traitement",closed:"Clôturée"};

function RequestField({name,label,placeholder,disabled}){
  const hint=useId();
  const [issue,setIssue]=useState("");
  const {min,max}=requestTextLimits[name];
  const multiline=name==="description";
  function check(event){
    const field=event.currentTarget;
    const message=requestTextIssue(name,field.value);
    field.setCustomValidity(message);
    setIssue(message);
  }
  const attributes={
    name,placeholder,disabled,required:true,minLength:min,maxLength:max,
    "aria-describedby":hint,"aria-invalid":issue?true:undefined,
    onInput:check,onInvalid:check,
  };
  return <label className={multiline?"span-2":undefined}>
    {label} *
    {multiline?<textarea {...attributes} rows="5"/>:<input {...attributes}/>}
    <small id={hint} className={issue?"form-error":"muted"}>
      {issue||("Au moins "+min+" caractères, sans les espaces au début et à la fin.")}
    </small>
  </label>;
}

export default function ClientRequests({enabled=false}){
  const queue=useRequestPages("/api/client/requests");
  async function create(event){
    event.preventDefault();
    if(!enabled||queue.writing||queue.checking||queue.notice?.received||!queue.ready)return;
    const form=event.currentTarget;
    // Autofill can bypass input events. Recheck before creating an attempt.
    for(const name of Object.keys(requestTextLimits)){
      const field=form.elements.namedItem(name);
      field.setCustomValidity(requestTextIssue(name,field.value));
    }
    if(!form.reportValidity())return;
    const data=Object.fromEntries(new FormData(form).entries());
    data.consent=data.consent==="on";
    if(await queue.save("POST",data,"Demande enregistrée. La supervision de votre organisation peut la consulter."))form.reset();
  }
  return <section className="assignment-panel" aria-label="Demandes de service">
    <span className="section-kicker">DEMANDES CLIENTS</span><h2>Mes demandes de sécurité</h2>
    <p className="muted">Vous voyez ici vos propres demandes. La supervision de votre organisation peut les consulter et les traiter. N’indiquez jamais de mots de passe, de codes d’alarme, de plans sensibles ni de renseignements médicaux.</p>
    {enabled&&queue.clientLocked?<p className="muted">Le formulaire a été retiré après un refus d’accès. Aucune demande ne sera renvoyée automatiquement.</p>
    :enabled?<form className="assignment-form" method="post" action="/api/client/requests" autoComplete="off" onSubmit={create}>
      <label>Service *<select name="service" disabled={queue.writing} required defaultValue=""><option value="" disabled>Choisir un service</option>{opts.map(([value,name])=><option value={value} key={value}>{name}</option>)}</select></label>
      <RequestField name="title" label="Objet" disabled={queue.writing} placeholder="Demande de sécurité ponctuelle"/>
      <RequestField name="description" label="Description" disabled={queue.writing} placeholder="Décrivez les grandes lignes du service souhaité sans détail sensible."/>
      <label className="consent span-2"><input name="consent" disabled={queue.writing} type="checkbox" required /><span>J'autorise GlobeSecure à traiter ces informations pour répondre à cette demande. *</span></label>
      <button type="submit" className="button button-primary" disabled={queue.writing||queue.checking||queue.notice?.received||!queue.ready}>
        {queue.writing?"Envoi…":queue.notice?.received?"Demande précédente reçue":"Transmettre la demande ↗"}
      </button>
      {queue.current?.error&&<p className="muted">Votre saisie est conservée. Actualisez la liste des demandes avant l’envoi.</p>}
    </form>:<p className="muted" role="status">La réception des nouvelles demandes est désactivée jusqu'à validation de la politique de confidentialité.</p>}
    <RequestPages queue={queue} labels={labels}>
      {item=><article key={item.id} tabIndex={-1} data-request-id={item.id}><span className="section-kicker">{labels[item.status]||item.status}</span><h3><bdi>{item.title}</bdi></h3>
        <p>Référence · <code dir="ltr">{item.id}</code></p>
        <p>{serviceLabels[item.service]} · <time dateTime={item.created_at}>{formatServiceTime(item.created_at)}</time></p>
        <p>{item.description}</p>
        <RequestTimeline item={item} />
      </article>}
    </RequestPages>
  </section>;
}
