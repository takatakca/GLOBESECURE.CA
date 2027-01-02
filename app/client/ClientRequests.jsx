"use client";
import {useId,useLayoutEffect,useRef,useState} from "react";
import RequestPages,{RequestTimeline,useRequestPages} from "../RequestPages";
import {formatServiceTime} from "../../lib/service-day.mjs";
import {requestTextIssue,requestTextLimits,serviceLabels} from "../../lib/client-requests.mjs";
import {beginClientReview} from "../../lib/service-client-review.mjs";
import styles from "./request-review.module.css";
const opts=Object.entries(serviceLabels);
const labels={submitted:"Reçue",acknowledged:"En traitement",closed:"Clôturée"};

const emptyDraft=Object.freeze({service:"",title:"",description:""});

function RequestField({name,label,placeholder,disabled,value,onChange}){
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
    name,placeholder,disabled,value,onChange,required:true,minLength:min,maxLength:max,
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

function formValues(form){
  // Autofill can bypass input events. Check the actual controls twice.
  for(const name of Object.keys(requestTextLimits)){
    const field=form.elements.namedItem(name);
    field.setCustomValidity(requestTextIssue(name,field.value));
  }
  if(!form.reportValidity())return null;
  const data=Object.fromEntries(new FormData(form).entries());
  return {...data,consent:data.consent==="on"};
}

export default function ClientRequests({enabled=false,view}){
  const queue=useRequestPages("/api/client/requests",view);
  const [draft,setDraft]=useState(emptyDraft);
  const [preview,setPreview]=useState(null);
  const [stale,setStale]=useState(false);
  const heading=useRef(null);
  const formRef=useRef(null);
  const busy=!enabled||queue.writing||queue.checking||queue.notice?.received||!queue.ready;
  const review=!busy&&preview?.notice===queue.notice&&preview?.review.signal===queue.current?.signal
    ?preview?.review:null;
  useLayoutEffect(()=>{
    if(!preview)return;
    if(!review||review.signal.aborted||document.hidden){
      preview.review.discard();
      setPreview(null);
      return;
    }
    heading.current?.focus();
  },[preview,review]);
  useLayoutEffect(()=>{
    if(!enabled||queue.clientLocked){
      setDraft(emptyDraft);
      setStale(false);
    }
  },[enabled,queue.clientLocked]);
  function edit(event){
    const field=event?.currentTarget;
    if(field&&Object.hasOwn(emptyDraft,field.name)){
      const {name,value}=field;
      setDraft(previous=>({...previous,[name]:value}));
    }
    preview?.review.discard();
    setPreview(null);
    setStale(false);
  }
  function revise(){
    edit();
    formRef.current?.elements.namedItem("title")?.focus();
  }
  function inspect(event){
    event.preventDefault();
    if(busy||review||document.hidden)return;
    const values=formValues(event.currentTarget);
    const next=beginClientReview(queue.query,queue.current,values);
    if(next){
      const {service,title,description}=values;
      setDraft({service,title,description});
      setPreview({review:next,notice:queue.notice});
      setStale(false);
    }
  }
  async function create(){
    const form=formRef.current;
    if(!form||!review||document.hidden)return;
    const data=review.confirm(queue.query,queue.current,formValues(form));
    setPreview(null);
    if(!data){
      setStale(true);
      return;
    }
    if(await queue.save("POST",data,"Demande enregistrée. La supervision de votre organisation peut la consulter."))setDraft(emptyDraft);
  }
  return <section className="assignment-panel" aria-label="Demandes de service">
    <span className="section-kicker">DEMANDES CLIENTS</span><h2>Mes demandes de sécurité</h2>
    <p className="muted">Vous voyez ici vos propres demandes. La supervision de votre organisation peut les consulter et les traiter. N’indiquez jamais de mots de passe, de codes d’alarme, de plans sensibles ni de renseignements médicaux.</p>
    {enabled&&queue.clientLocked?<p className="muted">Le formulaire a été retiré après un refus d’accès. Aucune demande ne sera renvoyée automatiquement.</p>
    :enabled&&!queue.ready?<p className="muted" role="status">Le formulaire reste masqué jusqu’à la vérification de votre accès aux demandes. Vous devrez confirmer à nouveau votre consentement.</p>
    :enabled?<form ref={formRef} className="assignment-form" method="post" action="/api/client/requests"
      autoComplete="off" onSubmit={inspect} onKeyDown={event=>{
        if(review&&event.key==="Escape"){event.preventDefault();revise();}
      }}>
      <label>Service *<select name="service" value={draft.service} onChange={edit} disabled={queue.writing} required><option value="" disabled>Choisir un service</option>{opts.map(([value,name])=><option value={value} key={value}>{name}</option>)}</select></label>
      <RequestField name="title" label="Objet" value={draft.title} onChange={edit} disabled={queue.writing} placeholder="Demande de sécurité ponctuelle"/>
      <RequestField name="description" label="Description" value={draft.description} onChange={edit} disabled={queue.writing} placeholder="Décrivez les grandes lignes du service souhaité sans détail sensible."/>
      <label className="consent span-2"><input name="consent" onChange={edit} autoComplete="off" disabled={queue.writing} type="checkbox" required /><span>J'autorise GlobeSecure à traiter ces informations pour répondre à cette demande. *</span></label>
      {review?<section className={styles.review} aria-label="Relecture de la demande">
        <h3 ref={heading} tabIndex={-1}>Vérifiez votre demande avant l’envoi</h3>
        <p>La supervision de votre organisation verra ces renseignements. Retirez tout code d’accès ou renseignement sensible.</p>
        <dl>
          <dt>Service</dt><dd>{serviceLabels[review.item.service]}</dd>
          <dt>Objet</dt><dd><bdi>{review.item.title}</bdi></dd>
          <dt>Description</dt><dd><bdi>{review.item.description}</bdi></dd>
        </dl>
        {queue.notice?.needsChoice&&<p>Un envoi reste à vérifier. Vous pouvez consulter son reçu sans le renvoyer.</p>}
        <div className={styles.actions}>
          <button type="button" className="button button-outline" onClick={revise}>Modifier la demande</button>
          <button type="button" className="button button-primary" onClick={create}>Confirmer l’envoi</button>
        </div>
      </section>:<button type="submit" className="button button-primary" disabled={busy}>
        {queue.writing?"Envoi…":queue.notice?.received?"Demande précédente reçue":"Relire avant l’envoi"}
      </button>}
      {stale&&<p className="form-error" role="alert">Le formulaire a changé. Relisez la demande avant de l’envoyer.</p>}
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
