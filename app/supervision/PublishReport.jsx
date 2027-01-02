"use client";
import { useEffect, useRef, useState } from "react";
import { reportPreview, reviewedPayload } from "../../lib/reports.mjs";
import styles from "./publish-report.module.css";

const empty = { incidentId: "", title: "", body: "" };
const categories = { access: "Accès", safety: "Sécurité", property: "Biens", medical: "Médical", other: "Autre" };

function describe(incident) {
  const date = new Date(incident.created_at).toLocaleString("fr-CA", {
    dateStyle: "short", timeStyle: "short", timeZone: "America/Toronto"
  });
  return [categories[incident.category] || "Incident", date, incident.id.slice(0, 8)].join(" · ");
}

export default function PublishReport({ incidents }) {
  const [draft, setDraft] = useState(empty);
  const [approval, setApproval] = useState(null);
  const [published, setPublished] = useState([]);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const choices = incidents.filter(incident => !published.includes(incident.id));
  const missing = !!draft.incidentId && !choices.some(item => item.id === draft.incidentId);
  const preview = reportPreview(draft, choices);
  const approved = !!reviewedPayload(draft, approval, choices);

  useEffect(() => {
    if (missing) setApproval(null);
  }, [missing]);

  function edit(field, value) {
    if (sending.current) return;
    setDraft(current => ({ ...current, [field]: value }));
    setApproval(null);
    setResult("");
  }

  async function submit(event) {
    event.preventDefault();
    if (sending.current || event.currentTarget.closest("fieldset[disabled]")) return;
    const payload = reviewedPayload(draft, approval, choices);
    if (!payload || !event.currentTarget.reportValidity()) return;
    sending.current = true;
    setBusy(true);
    setApproval(null);
    setResult("");
    try {
      const response = await fetch("/api/supervision/reports", {
        method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
      if (response.status === 409) {
        setPublished(ids => [...ids, payload.incidentId]);
        setResult("Un rapport existe déjà pour cet incident. Le brouillon reste dans cet onglet.");
        return;
      }
      const data = await response.json();
      if (response.status !== 201 || data?.ok !== true || !data.report?.id) {
        throw new Error("Publication non confirmée.");
      }
      setPublished(ids => [...ids, payload.incidentId]);
      setDraft(empty);
      setResult("Rapport publié dans l’espace client de cette organisation.");
    } catch {
      setResult("Publication non confirmée. Vérifiez le rapport avant de relire et de réessayer.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <form className={`publish-form ${styles.form}`} onSubmit={submit}
    method="post" action="/api/supervision/reports" aria-labelledby="report-heading">
    <h3 id="report-heading">Publier un rapport au client</h3>
    <p className="muted">Rédigez uniquement le texte destiné au client. Gardez les observations internes, la position GPS et les renseignements personnels hors du rapport.</p>
    <fieldset disabled={busy}>
      <label>Incident concerné (heure de Montréal)
        <select name="incidentId" required value={draft.incidentId}
          onChange={event => edit("incidentId", event.target.value)}>
          <option value="" disabled>{choices.length ? "Choisir un incident" : "Aucun incident disponible"}</option>
          {missing && <option value={draft.incidentId} disabled>Incident indisponible · {draft.incidentId.slice(0, 8)}</option>}
          {choices.map(item => <option key={item.id} value={item.id}>{describe(item)}</option>)}
        </select>
      </label>
      {missing && <p role="alert" className="form-error">L’incident choisi n’est plus disponible dans cette liste. Le texte est conservé dans cet onglet. Vérifiez votre sélection avant toute nouvelle relecture.</p>}
      <label>Titre du rapport (5 à 140 caractères)
        <input name="title" value={draft.title} minLength={5} maxLength={140} required
          onChange={event => edit("title", event.target.value)} />
      </label>
      <label>Résumé pour le client (40 à 5 000 caractères)
        <textarea name="body" value={draft.body} minLength={40} maxLength={5000} rows={5} required
          onChange={event => edit("body", event.target.value)} />
      </label>
      {!preview && draft.incidentId && !missing && <p className="muted">
        L’aperçu apparaît une fois le titre et le résumé complets. Les espaces au début et à la fin ne comptent pas.
      </p>}
      {preview && <section aria-labelledby="report-preview" className={styles.preview}>
        <h4 id="report-preview" className="section-kicker">APERÇU CLIENT</h4>
        <strong>{preview.title}</strong>
        <p>{preview.body}</p>
      </section>}
      <label className="publish-consent">
        <input type="checkbox" name="reviewed" required disabled={!preview} checked={approved}
          onChange={event => setApproval(event.target.checked ? draft : null)} />
        <span>J’ai vérifié l’incident choisi et relu le titre et le résumé de l’aperçu. Je confirme leur publication dans l’espace client de cette organisation.</span>
      </label>
      <button className="button button-primary" disabled={!approved || busy} type="submit">
        {busy ? "Publication…" : "Publier au client ↗"}
      </button>
    </fieldset>
    <p role="status" aria-atomic="true">{busy ? "Publication en cours…" : result}</p>
  </form>;
}
