"use client";
import { useEffect, useRef, useState } from "react";
import { validIncident } from "../../lib/incidents.mjs";
import { confirmedIncident } from "../../lib/shift-incidents.mjs";
import ShiftIncidentJournal from "./ShiftIncidentJournal";

export default function IncidentForm({ shiftId, disabled, onShiftConflict }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(null);
  const [showJournal, setShowJournal] = useState(false);
  const pending = useRef(null);
  const locked = disabled || busy || !!unconfirmed;

  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (locked || pending.current) return;
    const body = validIncident({ ...Object.fromEntries(new FormData(event.currentTarget)), shiftId });
    if (!body) {
      setFeedback("Vérifiez le quart, la catégorie et le compte rendu (20 à 4 000 caractères hors espaces de début et de fin).");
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
      if (response.status !== 201 || !confirmedIncident(result)) throw new Error();
      setSummary("");
      setFeedback("Rapport enregistré dans le journal de votre organisation.");
    } catch {
      if (pending.current === controller) {
        // A failed response does not tell us whether the write committed.
        // Keep the same text available and perform only a scoped read.
        setUnconfirmed(body);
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
      <select name="category" required disabled={locked}>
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
    <button className="button button-outline" disabled={locked} type="submit">
      {busy ? "Enregistrement…" : "Enregistrer le rapport ↗"}
    </button>
    {feedback && <p role="status">{feedback}</p>}
    <div className="shift-buttons">
      <button type="button" className="button button-outline button-small" aria-expanded={showJournal && !disabled && !busy}
        disabled={disabled || busy} onClick={() => setShowJournal(!showJournal)}>
        {showJournal ? "Masquer le journal" : "Voir mes signalements du quart"}
      </button>
      {unconfirmed && <button type="button" className="button button-outline button-small" disabled={disabled || busy}
        onClick={() => {
          setUnconfirmed(null);
          setFeedback("Saisie réactivée. Aucun nouvel envoi effectué.");
        }}>Reprendre la saisie sans envoyer</button>}
    </div>
    {showJournal && !disabled && !busy &&
      <ShiftIncidentJournal shiftId={shiftId} draft={unconfirmed} onShiftConflict={onShiftConflict}/>}
  </form>;
}
