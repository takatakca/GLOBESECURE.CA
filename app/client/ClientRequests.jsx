"use client";
import RequestPages,{RequestTimeline,useRequestPages} from "../RequestPages";
const opts=[["evenementiel","Événementiel"],["sante","Santé"],["entreprises","Entreprise"],["chantiers","Chantiers"],["commerces","Commerces"],["alarmes","Alarmes"],["autre","Autre service"]];
const labels={submitted:"Reçue",acknowledged:"En traitement",closed:"Clôturée"};
export default function ClientRequests({enabled=false}){
  const queue=useRequestPages("/api/client/requests");
  async function create(event){
    event.preventDefault();
    if(!enabled||queue.writing)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const data=Object.fromEntries(new FormData(form).entries());
    data.consent=data.consent==="on";
    if(await queue.save("POST",data,"Demande enregistrée. La supervision de votre organisation peut la consulter."))form.reset();
  }
  return <section className="assignment-panel" aria-label="Demandes de service">
    <span className="section-kicker">DEMANDES CLIENTS</span><h2>Mes demandes de sécurité</h2>
    <p className="muted">Vous voyez ici vos propres demandes. La supervision de votre organisation peut les consulter et les traiter. N’indiquez jamais de mots de passe, de codes d’alarme, de plans sensibles ni de renseignements médicaux.</p>
    {enabled?<form className="assignment-form" method="post" action="/api/client/requests" onSubmit={create}>
      <label>Service *<select name="service" disabled={queue.writing} required defaultValue=""><option value="" disabled>Choisir un service</option>{opts.map(([value,name])=><option value={value} key={value}>{name}</option>)}</select></label>
      <label>Objet *<input name="title" disabled={queue.writing} required minLength="5" maxLength="140" placeholder="Demande de sécurité ponctuelle" /></label>
      <label className="span-2">Description *<textarea name="description" disabled={queue.writing} minLength="30" maxLength="3000" rows="5" required placeholder="Décrivez les grandes lignes du service souhaité sans détail sensible." /></label>
      <label className="consent span-2"><input name="consent" disabled={queue.writing} type="checkbox" required /><span>J'autorise GlobeSecure à traiter ces informations pour répondre à cette demande. *</span></label>
      <button type="submit" className="button button-primary" disabled={queue.writing||!queue.current}>{queue.writing?"Envoi…":"Transmettre la demande ↗"}</button>
    </form>:<p className="muted" role="status">La réception des nouvelles demandes est désactivée jusqu'à validation de la politique de confidentialité.</p>}
    <RequestPages queue={queue} labels={labels}>
      {item=><article key={item.id}><span className="section-kicker">{labels[item.status]||item.status}</span><h3>{item.title}</h3>
        <p>{item.service} · <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString("fr-CA")}</time></p>
        <p>{item.description}</p>
        <RequestTimeline item={item} />
      </article>}
    </RequestPages>
  </section>;
}
