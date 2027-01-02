"use client";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { validIncident } from "../../lib/incidents.mjs";
import { journalMatches, prepareIncident } from "../../lib/shift-incidents.mjs";
import { retireIncident, submitIncident } from "../../lib/incident-submit.mjs";
import { lookupIncident } from "../../lib/incident-lookup.mjs";
import { formatIncidentTime } from "../../lib/incident-receipt.mjs";
import { onAgentSuspend } from "../../lib/agent-visibility.mjs";
import ShiftIncidentJournal from "./ShiftIncidentJournal";

function CheckSubmission({ draft, onOutcome }) {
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
    <p>Retrouvez cet envoi sans transmettre une deuxième fois le compte rendu.</p>
    <button type="button" className="button button-outline button-small" disabled={checking} onClick={check}>
      {checking ? "Vérification en cours…" : "Vérifier cet envoi sans le renvoyer"}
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
  const [showJournal, setShowJournal] = useState(false);
  const pending = useRef(null);
  const form = useRef(null);
  const locked = !verified || disabled || busy || review;
  const retry = journalMatches({ category, summary: summary.trim() }, unconfirmed);

  const suspend = useCallback(() => {
    const interrupted = retireIncident({ pending, form }, shiftId);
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
      setSummary("");
      setUnconfirmed(null);
      setReview(false);
      setShowJournal(false);
      setFeedback("Signalement retrouvé et confirmé. Aucun nouvel envoi effectué.");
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

  async function submit(event) {
    event.preventDefault();
    if (locked || pending.current || document.hidden || form.current?.hidden) return;
    const draft = validIncident({ category, summary, shiftId });
    if (!draft) {
      setFeedback("Vérifiez le quart, la catégorie et le compte rendu (20 à 4 000 caractères hors espaces de début et de fin).");
      return;
    }
    let body;
    try { body = prepareIncident(draft, unconfirmed); } catch { body = null; }
    if (!body) {
      setFeedback("Impossible de préparer un envoi sécurisé. Saisie conservée, aucun envoi effectué.");
      return;
    }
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

  return <form ref={form} className="incident-form" autoComplete="off" action="/api/agent/incidents" method="post" onSubmit={submit}>
    <h3>Signaler un incident</h3>
    <p className="muted">Rapport interne. Ne renseignez aucun dossier médical, numéro de pièce d’identité ni information sensible sur une personne.</p>
    <label>Type d’incident
      <select name="category" required disabled={locked} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="access">Accès</option>
        <option value="safety">Sécurité</option>
        <option value="property">Biens</option>
        <option value="medical">Situation nécessitant une assistance</option>
        <option value="other">Autre</option>
      </select>
    </label>
    <label>Compte rendu
      <textarea name="summary" rows="4" minLength={20} maxLength={4000} required disabled={locked}
        value={summary} onChange={event => setSummary(event.target.value)}
        placeholder="Décrivez les faits observables, sans détails personnels inutiles." />
    </label>
    {unconfirmed && !review && <p>{retry
      ? "La même tentative sera reprise pour éviter un doublon."
      : "Le contenu a changé. L’envoi créera un signalement distinct même si le précédent a été enregistré."}</p>}
    <button className="button button-outline" disabled={locked} type="submit">
      {busy ? "Enregistrement…" : retry ? "Reprendre cet envoi" : "Enregistrer le rapport ↗"}
    </button>
    {feedback && <p role="status">{feedback}</p>}
    {confirmed && <p>Dernier envoi confirmé dans cet onglet, enregistré le{" "}
      <time dateTime={confirmed.created_at}>{formatIncidentTime(confirmed.created_at)}</time> (heure de Montréal).
      {" "}Le journal identifie la ligne correspondante.</p>}
    {review && unconfirmed && !busy && !disabled && retry &&
      <CheckSubmission key={unconfirmed.attemptId} draft={unconfirmed} onOutcome={checked} />}
    <div className="shift-buttons">
      <button type="button" className="button button-outline button-small" aria-expanded={showJournal && !disabled && !busy}
        disabled={disabled || busy} onClick={() => setShowJournal(!showJournal)}>
        {showJournal ? "Masquer le journal" : "Voir mes signalements du quart"}
      </button>
      {review && <button type="button" className="button button-outline button-small" disabled={disabled || busy}
        onClick={() => {
          setReview(false);
          setFeedback("Saisie réactivée. Aucun nouvel envoi effectué.");
        }}>Reprendre la saisie sans envoyer</button>}
    </div>
    {showJournal && !disabled && !busy &&
      <ShiftIncidentJournal shiftId={shiftId} draft={unconfirmed} confirmed={confirmed}
        onShiftConflict={shiftConflict} onAccessDenied={denyAccess}/>}
  </form>;
}
