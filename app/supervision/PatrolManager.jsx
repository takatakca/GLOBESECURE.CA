"use client";
import {useCallback,useLayoutEffect,useRef,useState} from "react";
import {flushSync} from "react-dom";
import CheckpointQr from "./CheckpointQr";
import {reconcileCheckpointReceipt} from "../../lib/checkpoint-version.mjs";
import {validCheckpointPage,validPointSites} from "../../lib/patrol-point-page.mjs";
import {requestCheckpointChange} from "../../lib/checkpoint-receipt.mjs";
import {copyCheckpointCode,onCheckpointSuspend,retireCheckpointPanel} from "../../lib/checkpoint-suspension.mjs";
import {withPatrolDeadline} from "../../lib/patrol-deadline.mjs";
import {validPatrolResponse} from "../../lib/patrol-response.mjs";
import PatrolVisitHistory from "./PatrolVisitHistory";
const patrol="/api/supervision/patrol";
function read(url,signal,deny){
  return withPatrolDeadline(signal,async child=>{
    const response=await fetch(url,{cache:"no-store",signal:child,mode:"same-origin",credentials:"same-origin",redirect:"error"});
    if(child.aborted||response.redirected)return null;
    if([401,403].includes(response.status)){deny();return null;}
    if(!validPatrolResponse(response))return null;
    return response.json();
  });
}
const errors={
  denied:"Accès à la supervision refusé.",
  stale:"Le point ou le site a changé. Actualisez les points et vérifiez leur état.",
  invalid:"Vérifiez le site, le nom du point et la sélection avant de poursuivre.",
  uncertain:"Enregistrement non confirmé. Vérifiez le répertoire avant toute nouvelle opération. Si un code a été émis sans être affiché, remplacez-le sur le point existant.",
};
export default function PatrolManager(){
  const [sites,setSites]=useState([]);
  const [siteError,setSiteError]=useState("");
  const [cursors,setCursors]=useState([null]);
  const [page,setPage]=useState(null);
  const {checkpoints=[],next_after:next}=page||{};
  const [paused,setPaused]=useState(false);
  const [notice,setNotice]=useState("");
  const [receipt,setReceipt]=useState(null);
  const newCode=receipt?.code;
  const [pending,setPending]=useState("read");
  const busy=Boolean(pending);
  const [error,setError]=useState("");
  const [feedback,setFeedback]=useState("");
  const active=useRef(null);
  const writing=useRef(false);
  const copy=useRef(null);
  const locked=useRef(false);
  const issued=useRef(false);
  const pause=useCallback((denied=false)=>{
    if(locked.current&&!active.current&&!denied)return;
    const uncertain=retireCheckpointPanel({active,writing,copy,locked});
    setPaused(true);setReceipt(null);setFeedback("");setSites([]);setPage(null);setSiteError("");
    setPending("");
    setCursors([null]);
    setError(denied?errors.denied:"");
    if(uncertain)setNotice(errors.uncertain);
    else if(issued.current)setNotice("Émission confirmée. Le code confidentiel a été masqué et ne sera plus affiché. Si vous ne l’avez pas conservé, vérifiez le point existant avant de remplacer son code.");
    issued.current=false;
  },[]);
  const denyAccess=useCallback(()=>pause(true),[pause]);
  useLayoutEffect(()=>{
    if(receipt?.outdated)issued.current=false;
    return ()=>{copy.current=null;};
  },[newCode,receipt?.outdated]);
  // Keep only the current page and the cursor that starts each visited page.
  // A write and its follow-up read share a lock. A retry only reads the list.
  const load=useCallback(async (path,change,resume=false)=>{
    if(active.current||document.hidden||locked.current!==resume||(change&&resume))return;
    const controller=new AbortController();
    active.current=controller;
    const {signal}=controller;
    setPending(change?"write":"read");setError("");
    let confirmed=false;
    function deny(){
      if(!signal.aborted)denyAccess();
    }
    try{
      if(change){
        copy.current=null;issued.current=false;
        setFeedback("");setReceipt(null);setNotice("");
        writing.current=true;
        const result=await requestCheckpointChange(change,signal);
        if(signal.aborted)return;
        if(document.hidden)return pause();
        writing.current=false;
        if(result.kind==="denied")return deny();
        if(result.kind!=="issued"&&result.kind!=="updated"){
          if(result.kind!=="invalid"||change.method==="PATCH")setPage(null);
          if(result.kind==="uncertain")setNotice(errors.uncertain);
          else setError(errors[result.kind]??errors.uncertain);
          return;
        }
        confirmed=true;
        if(result.kind==="issued"){issued.current=true;setReceipt(result.receipt);}
        change.form?.reset();
        setFeedback(change.success);
        setCursors(path);setPage(null);setPending("read");
      }
      const after=path.at(-1);
      const url=patrol+"?view=points"+(after?"&after="+encodeURIComponent(after):"");
      const [data,locations]=await Promise.all([read(url,signal,deny),read("/api/supervision/sites",signal,deny)]);
      if(signal.aborted)return;
      if(document.hidden)return pause();
      const available=validPointSites(locations);
      setSites(available?locations.sites:[]);
      setSiteError(available?"":"Liste des sites indisponible. Actualisez pour pouvoir créer un point.");
      if(!validCheckpointPage(data,path.slice(1)))throw Error();
      setReceipt(previous=>reconcileCheckpointReceipt(previous,data.checkpoints));
      locked.current=false;
      setPaused(false);setPage(data);setCursors(path);
    }catch{
      if(signal.aborted)return;
      setPage(null);
      if(change&&!confirmed)setNotice(errors.uncertain);
      else setError(confirmed?"Enregistrement confirmé. La liste est indisponible. Actualisez les points sans répéter l’opération.":
        "Lecture impossible. Actualisez les points de contrôle.");
    }finally{
      if(active.current===controller){active.current=null;writing.current=false;setPending("");}
    }
  },[denyAccess,pause]);
  useLayoutEffect(()=>{
    // Unmount the code, print layout, form and independent history reader
    // synchronously before a browser can cache this page for restoration.
    const detach=onCheckpointSuspend(()=>flushSync(()=>pause()));
    if(document.hidden)pause();
    else load([null]);
    return ()=>{detach();active.current?.abort();active.current=null;copy.current=null;};
  },[load,pause]);
  function create(event){
    event.preventDefault();if(busy||!page||siteError)return;
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const body=Object.fromEntries(new FormData(form).entries());
    const site=sites.find(item=>item.id===body.siteId&&item.active===true);
    if(!site){setError(errors.invalid);return;}
    load([null],{method:"POST",body,siteName:site.name,form,success:"Point créé. Le code confidentiel n'est visible qu'ici, maintenant."});
  }
  function toggle(item){
    load(cursors,{method:"PATCH",previous:item,body:{id:item.id,active:!item.active,version:item.version,siteActive:item.site_active},
      success:item.site_active?"État du point de contrôle mis à jour.":"Point mis à jour. Le site reste inactif et les passages restent suspendus."});
  }
  function rotate(item){
    const warning=item.site_active?"":"Ce site est inactif. Le remplacement du code ne réactive pas les passages. ";
    if(busy||!window.confirm(item.site_name+" — "+item.label+"\n"+warning+"L’ancien code deviendra immédiatement invalide. Générer un nouveau code ?"))return;
    load(cursors,{method:"PATCH",previous:item,body:{id:item.id,action:"rotate",version:item.version,siteActive:item.site_active},
      success:"Code renouvelé. L'ancien code est maintenant invalide. Conservez ce nouveau code."});
  }
  async function copyCode(){
    if(locked.current)return;
    const result=await copyCheckpointCode(newCode,copy);
    if(result&&!locked.current&&!document.hidden)setFeedback(result==="copied"?"Code copié.":"Copie impossible. Sélectionnez le code affiché.");
  }
  if(paused)return <section className="assignment-panel" aria-label="Points de contrôle de ronde">
    <h2>Points de contrôle</h2>
    <p role="status">Les points, les codes et les passages sont masqués. Actualisez les points pour vérifier vos accès.</p>
    {notice&&<p role="alert" className="form-error">{notice}</p>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    <button type="button" className="button button-outline button-small" disabled={busy}
      onClick={()=>load([null],null,true)}>{busy?"Vérification…":"Actualiser les points"}</button>
  </section>;
  return <section className="assignment-panel" aria-label="Points de contrôle de ronde">
    <span className="section-kicker">RONDES DE SÉCURITÉ</span><h2>Points de contrôle</h2>
    <p className="muted">Créez un point pour un site actif. Le code confidentiel est fourni une seule fois. Quitter cet onglet ferme le formulaire et masque définitivement le code. Gardez-le hors du système et placez-le au point prévu. La connaissance du code ne prouve pas automatiquement une présence physique.</p>
    {notice&&<p role="alert" className="form-error">{notice}</p>}
    <form className="assignment-form" onSubmit={create}>
      <label>Site actif *<select name="siteId" disabled={busy} required defaultValue=""><option value="" disabled>Choisir un site</option>{sites.filter(x=>x.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Nom du point *<input name="label" disabled={busy} minLength="3" maxLength="120" required placeholder="Entrée principale" /></label>
      <button type="submit" className="button button-primary" disabled={busy||!page||!sites.some(x=>x.active)}>{pending==="write"?"Enregistrement…":"Créer un point ↗"}</button>
    </form>
    {siteError&&<p role="alert" className="form-error">{siteError}</p>}
    {newCode&&<div className="patrol-code" role="status">
      <strong>{receipt.site_name} · {receipt.label} — affichage unique</strong>
      {!receipt.site_active&&<p>Site inactif. Les passages sont suspendus même avec ce code.</p>}
      <code>{newCode}</code>
      <p>Ce QR est calculé directement dans votre navigateur. Imprimez-le uniquement pour le lieu protégé. Une photo du QR pourrait permettre un passage fictif. Masquer le code n’efface pas le presse-papiers ni les impressions.</p>
      <CheckpointQr code={newCode} />
      <button type="button" className="button button-outline button-small" onClick={()=>{if(!locked.current&&!document.hidden)window.print();}}>Imprimer le QR</button>
      <button type="button" className="button button-outline button-small" onClick={copyCode}>Copier le code</button>
      <button type="button" className="button button-outline button-small" onClick={()=>{copy.current=null;issued.current=false;setReceipt(null);setFeedback("");}}>Masquer le code affiché</button>
    </div>}
    {receipt?.outdated?<p role="alert" className="form-error">Le point a changé depuis l’émission du code. Vérifiez sa version avant d’utiliser une copie imprimée.</p>:
      feedback&&<p role="status" className="shift-message">{feedback}</p>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    <nav id="pages-points" tabIndex={-1} aria-label="Pages des points de contrôle" style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",marginTop:24}}>
      {cursors.length>2&&<button className="button button-outline button-small" type="button" aria-controls="liste-points"
        disabled={busy} onClick={()=>load([null])}>Première page</button>}
      <button className="button button-outline button-small" type="button" aria-controls="liste-points"
        disabled={busy||cursors.length===1} onClick={()=>load(cursors.slice(0,-1))}>Page précédente</button>
      <span role="status" aria-atomic="true">{pending==="read"?"Chargement des points…":
        <>Page {cursors.length}{page&&<> · {checkpoints.length} point{checkpoints.length!==1?"s":""} sur cette page</>}</>}</span>
      <button className="button button-outline button-small" type="button" aria-controls="liste-points"
        disabled={busy||!next} onClick={()=>load([...cursors,next])}>Page suivante</button>
      <button className="button button-outline button-small" type="button" disabled={busy}
        onClick={()=>load(cursors)}>Actualiser les points</button>
    </nav>
    <div className="assignment-list" id="liste-points" aria-busy={busy}>
      {checkpoints.map(item=><article key={item.id}>
        <span className="section-kicker">{item.active?"POINT ACTIF":"POINT DÉSACTIVÉ"}</span>
        <h3>{item.label}</h3>
        <p>{item.site_name} · {item.site_active?"Site actif":"Site inactif"}</p>
        {!item.site_active&&<p>Passages suspendus. Modifier ce point ne réactive pas le site.</p>}
        <button className="button button-outline button-small" type="button" disabled={busy}
          onClick={()=>toggle(item)}>{item.active?"Désactiver le point":"Réactiver le point"}</button>{" "}
        {item.active&&<button className="button button-outline button-small" type="button"
          disabled={busy} onClick={()=>rotate(item)}>Régénérer le code</button>}
      </article>)}
      {page&&!checkpoints.length&&<p className="muted">Aucun point de contrôle sur cette page.</p>}
    </div>
    {checkpoints.length>0&&(next||cursors.length>1)&&<a className="text-link" href="#pages-points">Retour à la navigation des points de contrôle ↑</a>}
    <PatrolVisitHistory sites={sites} siteError={siteError} onDenied={denyAccess} />
  </section>;
}
