"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { validIncident } from "../../lib/incidents.mjs";
import { journalMatches, prepareIncident } from "../../lib/shift-incidents.mjs";
import { submitIncident } from "../../lib/incident-submit.mjs";
import { lookupIncident } from "../../lib/incident-lookup.mjs";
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
    function visibility() { if (document.hidden) suspend(); }
    function restore(event) { if (event.persisted) suspend(); }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", restore);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  async function check() {
    if (owner.current || document.hidden) return;
    const controller = new AbortController();
    owner.current = controller;
    setChecking(true);
    const outcome = await lookupIncident(draft, { signal: controller.signal }).catch(() => "unknown");
    if (owner.current !== controller) return;
    owner.current = null;
    setChecking(false);
    if (!document.hidden) onOutcome(outcome);
  }

  return <div>
    <p>Retrouvez cet envoi sans transmettre une deuxième fois le compte rendu.</p>
    <button type="button" className="button button-outline button-small" disabled={checking} onClick={check}>
      {checking ? "Vérification en cours…" : "Vérifier cet envoi sans le renvoyer"}
    </button>
  </div>;
}

export default function IncidentForm({ shiftId, disabled, onShiftConflict }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [category, setCategory] = useState("access");
  const [unconfirmed, setUnconfirmed] = useState(null);
  const [review, setReview] = useState(false);
  const [showJournal, setShowJournal] = useState(false);
  const pending = useRef(null);
  const locked = disabled || busy || review;
  const retry = journalMatches({ category, summary: summary.trim() }, unconfirmed);

  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  function checked(outcome) {
    if (outcome === "matched") {
      setSummary("");
      setUnconfirmed(null);
      setReview(false);
      setShowJournal(false);
      setFeedback("Signalement retrouvé et confirmé. Aucun nouvel envoi effectué.");
    } else if (outcome === "shift") {
      setFeedback("Quart à vérifier. Le brouillon sera effacé si le quart a changé.");
      onShiftConflict();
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
    if (locked || pending.current) return;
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
    pending.current = controller;
    setBusy(true);
    setShowJournal(false);
    setFeedback("");
    try {
      const result = await submitIncident(body, { signal: controller.signal });
      if (pending.current !== controller) return;
      if (result === "conflict") {
        setFeedback("Cette tentative correspond déjà à un autre contenu. Vérifiez le journal avant un nouvel envoi.");
        setUnconfirmed(null);
        setReview(true);
        setShowJournal(true);
        return;
      }
      if (result === "shift") {
        setFeedback("Rapport refusé. Vérifiez votre quart. Le brouillon sera effacé si le quart a changé.");
        onShiftConflict();
        return;
      }
      if (result === "invalid") {
        setFeedback("Rapport refusé. Vérifiez le quart et les champs du formulaire.");
        return;
      }
      if (result !== "created" && result !== "replayed") throw new Error();
      setUnconfirmed(null);
      setSummary("");
      setFeedback(result === "replayed" ? "Rapport déjà enregistré. Aucun doublon créé." : "Rapport enregistré dans le journal de votre organisation.");
    } catch {
      if (pending.current === controller) {
        // A failed response does not tell us whether the write committed.
        // Keep the same text available and perform only a scoped read.
        setUnconfirmed(body);
        setReview(true);
        setShowJournal(true);
        setFeedback("Enregistrement non confirmé. Vérifiez le journal avant tout nouvel envoi.");
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return <form className="incident-form" action="/api/agent/incidents" method="post" onSubmit={submit}>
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
      <ShiftIncidentJournal shiftId={shiftId} draft={unconfirmed} onShiftConflict={onShiftConflict}/>}
  </form>;
}
