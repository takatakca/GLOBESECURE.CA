"use client";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { fitsIncidentRequest, incidentSummary } from "../../lib/incidents.mjs";
import { DEFAULT_JSON_BYTES } from "../../lib/read-json.mjs";
import { planIncident } from "../../lib/incident-review.mjs";
import { journalMatches } from "../../lib/shift-incidents.mjs";
import { retireIncident, submitIncident } from "../../lib/incident-submit.mjs";
import { lookupIncident } from "../../lib/incident-lookup.mjs";
import { formatIncidentTime } from "../../lib/incident-receipt.mjs";
import { onAgentSuspend } from "../../lib/agent-visibility.mjs";
import ShiftIncidentJournal from "./ShiftIncidentJournal";

const sizeWarning = `L’envoi complet dépasse ${DEFAULT_JSON_BYTES.toLocaleString("fr-CA")} octets. Raccourcissez le compte rendu. Votre saisie est conservée.`;
const encodingWarning = "Le texte contient un caractère incompatible. Retapez la partie copiée ou incomplète.";

function CheckSubmission({ draft, onCheck, onOutcome }) {
  const [checking, setChecking] = useState(false);
  const owner = useRef(null);
  useLayoutEffect(() => {
    function cancel() {
      owner.current?.abort();
      owner.current = null;
    }
    function suspend() { cancel(); setChecking(false); }
    const detach = onAgentSuspend(suspend);
    return () => {
      cancel();
      detach();
    };
  }, []);

  async function check() {
    if (owner.current || document.hidden) return;
    onCheck();
    const controller = new AbortController();
    owner.current = controller;
    setChecking(true);
    let receipt;
    const outcome = await lookupIncident(draft, {
      signal: controller.signal, onReceipt(value) { receipt = value; }
    }).catch(() => "unknown");
    if (owner.current !== controller) return;
    owner.current = null;
    setChecking(false);
    if (!document.hidden) onOutcome(outcome, receipt);
  }

  return <div>
    <p>Retrouvez l’envoi initial sans transmettre votre saisie.</p>
    <button type="button" className="button button-outline button-small" disabled={checking} onClick={check}>
      {checking ? "Vérification en cours…" : "Vérifier l’envoi initial sans le renvoyer"}
    </button>
  </div>;
}

export default function IncidentForm({ shiftId, disabled, verified, onVerify, onShiftConflict, onAccessDenied }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [category, setCategory] = useState("access");
  const [unconfirmed, setUnconfirmed] = useState(null);
  const [confirmed, setConfirmed] = useState(null);
  const [review, setReview] = useState(false);
  const [proposal, setProposal] = useState(null);
  const [showJournal, setShowJournal] = useState(false);
  const pending = useRef(null);
  const form = useRef(null);
  const summaryHint = useId();
  const locked = !verified || disabled || busy || review;
  const retry = journalMatches({ category, summary: summary.trim() }, unconfirmed);

  const suspend = useCallback(() => {
    const interrupted = retireIncident({ pending, form }, shiftId);
    setProposal(null);
    setConfirmed(null);
    setShowJournal(false);
    setBusy(false);
    if (interrupted) {
      setUnconfirmed(interrupted);
      setReview(true);
      setFeedback("Enregistrement non confirmé. Vérifiez cet envoi avant de le reprendre.");
    }
  }, [shiftId]);

  useLayoutEffect(() => {
    const detach = onAgentSuspend(suspend);
    return () => {
      detach();
      const attempt = pending.current;
      pending.current = null;
      attempt?.controller.abort();
    };
  }, [suspend]);

  // A separate shift or position request can lose access while the
  // incident POST is awaiting its receipt.
  useLayoutEffect(() => {
    if (!verified) suspend();
  }, [verified, suspend]);

  function denyAccess() {
    suspend();
    onAccessDenied();
  }

  function shiftConflict() {
    setShowJournal(false);
    onShiftConflict();
  }

  function checked(outcome, receipt) {
    if (outcome === "denied") return denyAccess();
    if (outcome === "matched") {
      setConfirmed(receipt);
      if (retry) setSummary("");
      setUnconfirmed(null);
      setReview(false);
      setShowJournal(false);
      setFeedback(retry ? "Signalement retrouvé et confirmé. Aucun nouvel envoi effectué."
        : "Envoi initial confirmé. Vos modifications sont conservées ici. Les envoyer créerait un autre signalement.");
    } else if (outcome === "shift") {
      setFeedback("Quart à vérifier. Le brouillon sera effacé si le quart a changé.");
      shiftConflict();
    } else if (outcome === "different") {
      setUnconfirmed(null);
      setFeedback("Un autre contenu est associé à cette tentative. Saisie conservée. Consultez le journal avant tout nouvel envoi.");
    } else if (outcome === "pending") {
      setFeedback("Ce signalement n’apparaît pas encore. Il peut être en cours d’enregistrement. Vérifiez à nouveau dans un instant.");
    } else {
      setFeedback("Vérification indisponible. Saisie conservée. Réessayez la vérification ou consultez le journal.");
    }
  }

  async function submit(event, approval = null) {
    event.preventDefault();
    if (!verified || disabled || busy || pending.current || document.hidden || form.current?.hidden) return;
    if (approval ? !review || approval !== proposal : review) return;
    const plan = planIncident({ category, summary, shiftId }, unconfirmed, approval);
    if (plan.kind === "tooLarge") {
      setFeedback(sizeWarning);
      return;
    }
    if (plan.kind === "invalid") {
      setFeedback(incidentSummary(summary).error === "encoding" ? encodingWarning
        : "Vérifiez le quart, la catégorie et la longueur du compte rendu.");
      return;
    }
    if (plan.kind === "review") {
      setReview(true);
      setProposal(plan.proposal);
      setFeedback("Aucun nouvel envoi effectué. Vérifiez l’envoi initial ou confirmez la création d’un autre signalement.");
      return;
    }
    setProposal(null);
    setReview(false);
    if (plan.kind === "expired") {
      setFeedback("Cette confirmation a expiré. Vérifiez le quart et relisez votre saisie.");
      return;
    }
    if (plan.kind !== "send") {
      setFeedback("Impossible de préparer un envoi sécurisé. Saisie conservée, aucun envoi effectué.");
      return;
    }
    const { body } = plan;
    const controller = new AbortController();
    const attempt = { controller, body };
    pending.current = attempt;
    setBusy(true);
    setShowJournal(false);
    setConfirmed(null);
    setFeedback("");
    try {
      let receipt;
      const result = await submitIncident(body, {
        signal: controller.signal, onReceipt(value) { receipt = value; }
      });
      if (pending.current !== attempt) return;
      if (document.hidden) return suspend();
      if (result === "denied") return denyAccess();
      if (result === "conflict") {
        setFeedback("Cette tentative correspond déjà à un autre contenu. Vérifiez le journal avant un nouvel envoi.");
        setUnconfirmed(null);
        setReview(true);
        setShowJournal(true);
        return;
      }
      if (result === "shift") {
        setFeedback("Rapport refusé. Vérifiez votre quart. Le brouillon sera effacé si le quart a changé.");
        shiftConflict();
        return;
      }
      if (result === "tooLarge") {
        setFeedback(sizeWarning);
        return;
      }
      if (result === "invalid") {
        setFeedback("Rapport refusé. Vérifiez le quart et les champs du formulaire.");
        return;
      }
      if (result !== "created" && result !== "replayed") throw new Error();
      setConfirmed(receipt);
      setUnconfirmed(null);
      setSummary("");
      setFeedback(result === "replayed" ? "Rapport déjà enregistré. Aucun doublon créé." : "Rapport enregistré dans le journal de votre organisation.");
    } catch {
      if (pending.current === attempt) {
        if (document.hidden) return suspend();
        // A failed response does not tell us whether the write committed.
        // Keep the same text available and perform only a scoped read.
        setUnconfirmed(body);
        setReview(true);
        setShowJournal(true);
        setFeedback("Enregistrement non confirmé. Vérifiez le journal avant tout nouvel envoi.");
      }
    } finally {
      if (pending.current === attempt) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  if (!verified) return <div className="incident-form">
    <h3>Signaler un incident</h3>
    <p role="status">Saisie et journal masqués. Vérifiez le quart pour retrouver votre saisie.
      {" "}Un changement de quart efface le brouillon.</p>
    {onVerify && <button type="button" className="button button-outline" disabled={disabled}
      onClick={onVerify}>Vérifier mon quart</button>}
  </div>;

  const details = incidentSummary(summary);
  const overBudget = !details.error && !fitsIncidentRequest({ category, summary: details.summary, shiftId });
  function clearInputWarning() {
    if (feedback === sizeWarning || feedback === encodingWarning) setFeedback("");
  }
  return <form ref={form} className="incident-form" autoComplete="off" action="/api/agent/incidents" method="post" onSubmit={submit}>
    <h3>Signaler un incident</h3>
    <p className="muted">Rapport interne. Ne renseignez aucun dossier médical, numéro de pièce d’identité ni information sensible sur une personne.</p>
    <label>Type d’incident
      <select name="category" required disabled={locked} value={category}
        onChange={event => { clearInputWarning(); setCategory(event.target.value); }}>
        <option value="access">Accès</option>
        <option value="safety">Sécurité</option>
        <option value="property">Biens</option>
        <option value="medical">Situation nécessitant une assistance</option>
        <option value="other">Autre</option>
      </select>
    </label>
    <label>Compte rendu
      <textarea name="summary" rows="4" minLength={20} maxLength={4000} required disabled={locked}
        aria-describedby={summaryHint} aria-invalid={!!summary && (!!details.error || overBudget)}
        value={summary} onChange={event => { clearInputWarning(); setSummary(event.target.value); }}
        placeholder="Décrivez les faits observables, sans détails personnels inutiles." />
    </label>
    <p id={summaryHint} className="muted">
      {details.error === "encoding" ? encodingWarning : overBudget ? sizeWarning :
        details.error === "short"
          ? `${details.count} sur 20 caractères requis, sans les espaces au début et à la fin.`
          : "Longueur minimale atteinte."}
      {" "}Place restante dans le champ (certains symboles comptent double) · {4000 - summary.length} sur 4 000.
    </p>
    {unconfirmed && !review && <p>{retry
      ? "La même tentative sera reprise pour éviter un doublon."
      : "La saisie a changé. Vous pourrez vérifier l’envoi initial avant de créer un autre signalement."}</p>}
    <button className="button button-outline" disabled={locked} type="submit">
      {busy ? "Enregistrement…" : retry ? "Reprendre cet envoi" : unconfirmed ? "Relire avant d’envoyer" : "Enregistrer le rapport ↗"}
    </button>
    {feedback && <p role="status">{feedback}</p>}
    {confirmed && <p>Dernier envoi confirmé dans cet onglet, enregistré le{" "}
      <time dateTime={confirmed.created_at}>{formatIncidentTime(confirmed.created_at)}</time> (heure de Montréal).
      {" "}Le journal identifie la ligne correspondante.</p>}
    {review && unconfirmed && !busy && !disabled &&
      <CheckSubmission key={unconfirmed.attemptId} draft={unconfirmed} onCheck={() => setProposal(null)} onOutcome={checked} />}
    {proposal && review && !busy && !disabled && <div>
      <p role="alert">Le rapport initial a peut-être déjà été enregistré. Le nouvel envoi créera un signalement distinct.
        Il ne corrigera pas l’original. Vous ne pourrez plus vérifier l’envoi initial par ce bouton.</p>
      <button type="button" className="button button-outline" onClick={event => submit(event, proposal)}>
        Confirmer et envoyer un signalement distinct
      </button>
    </div>}
    <div className="shift-buttons">
      <button type="button" className="button button-outline button-small" aria-expanded={showJournal && !disabled && !busy}
        disabled={disabled || busy} onClick={() => setShowJournal(!showJournal)}>
        {showJournal ? "Masquer le journal" : "Voir mes signalements du quart"}
      </button>
      {review && <button type="button" className="button button-outline button-small" disabled={disabled || busy}
        onClick={() => {
          setProposal(null);
          setReview(false);
          setFeedback("Saisie réactivée. Aucun nouvel envoi effectué.");
        }}>Reprendre la saisie sans envoyer</button>}
    </div>
    {showJournal && !disabled && !busy &&
      <ShiftIncidentJournal shiftId={shiftId} draft={unconfirmed} confirmed={confirmed}
        onShiftConflict={shiftConflict} onAccessDenied={denyAccess}/>}
  </form>;
}
