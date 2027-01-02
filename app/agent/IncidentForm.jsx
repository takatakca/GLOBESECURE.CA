"use client";
import { useEffect, useRef, useState } from "react";
import { validIncident } from "../../lib/incidents.mjs";
import { confirmedIncident, journalMatches, prepareIncident } from "../../lib/shift-incidents.mjs";
import ShiftIncidentJournal from "./ShiftIncidentJournal";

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
    const timeout = setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    setShowJournal(false);
    setFeedback("");
    try {
      const response = await fetch("/api/agent/incidents", {
        method: "POST", credentials: "same-origin", signal: controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      if (pending.current !== controller) return;
      if (response.status === 409) {
        const detail = await response.json();
        if (pending.current !== controller) return;
        if (detail?.code === "INCIDENT_ATTEMPT_CONFLICT") {
          setFeedback("Cette tentative correspond déjà à un autre contenu. Vérifiez le journal avant un nouvel envoi.");
          setUnconfirmed(null);
          setReview(true);
          setShowJournal(true);
          return;
        }
        setFeedback("Rapport refusé. Vérifiez votre quart. Le brouillon sera effacé si le quart a changé.");
        onShiftConflict();
        return;
      }
      if (response.status === 400) {
        setFeedback("Rapport refusé. Vérifiez le quart et les champs du formulaire.");
        return;
      }
      const result = await response.json();
      if (pending.current !== controller) return;
      const replay = response.status === 200 && result?.replayed === true;
      if ((!replay && response.status !== 201) || !confirmedIncident(result)) throw new Error();
      setUnconfirmed(null);
      setSummary("");
      setFeedback(replay ? "Rapport déjà enregistré. Aucun doublon créé." : "Rapport enregistré dans le journal de votre organisation.");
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
      clearTimeout(timeout);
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
