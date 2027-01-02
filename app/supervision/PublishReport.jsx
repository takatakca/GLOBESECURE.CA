"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { copiedNoteFields, reportFieldError, reportPreview, reportSize } from "../../lib/reports.mjs";
import { checkReportReceipt, publishReviewedReport } from "../../lib/report-receipt.mjs";
import { currentPublication, visibleReportDraft, watchPendingReports } from "../../lib/pending-read.mjs";
import styles from "./publish-report.module.css";

const empty = { incidentId: "", title: "", body: "" };
const allIncidents = { day: null, category: null };
const categories = { access: "Accès", safety: "Sécurité", property: "Biens", medical: "Médical", other: "Autre" };

function describe(incident) {
  const date = new Date(incident.created_at).toLocaleString("fr-CA", {
    dateStyle: "short", timeStyle: "short", timeZone: "America/Toronto"
  });
  return [categories[incident.category] || "Incident", date, incident.id.slice(0, 8)].join(" · ");
}

export default function PublishReport() {
  const [draft, setDraft] = useState(empty);
  const [approval, setApproval] = useState(null);
  const [proof, setProof] = useState(null);
  const [path, setPath] = useState([null]);
  const [filters, setFilters] = useState(allIncidents);
  const [view, setView] = useState(null);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(null);
  const [unconfirmed, setUnconfirmed] = useState(() => new Set());
  const needsCheck = unconfirmed.has(draft.incidentId);
  const sending = useRef(false);
  const current = view?.path === path && view.filters === filters && !view.signal.aborted ? view : null;
  const choices = current?.page?.incidents || [];
  const selected = choices.find(item => item.id === draft.incidentId);
  const copied = copiedNoteFields(draft, selected);
  function description(field, hint) {
    if (!copied.includes(field)) return hint;
    return hint ? hint + " report-note-warning" : "report-note-warning";
  }
  const missing = !!current?.page && !!draft.incidentId && !selected;
  const visible = visibleReportDraft(draft.incidentId, current, proof);
  const canCheck = !!current?.page && (needsCheck || (missing && !visible));
  // Explain why a field that passes the browser's minimum still needs editing.
  const titleError = draft.title.length >= 5 && reportFieldError("title", draft.title);
  const bodyError = draft.body.length >= 40 && reportFieldError("body", draft.body);
  const preview = reportPreview(draft, choices);
  const size = preview ? reportSize(draft) : null;
  const oversized = !!size?.excess;
  const sizeHint = oversized ? "report-size report-limit" : size ? "report-size" : undefined;
  const approved = !!currentPublication(draft, approval, current, needsCheck);

  useLayoutEffect(() => watchPendingReports(path, filters, next => {
    if (next) return setView(next);
    // Withdraw private controls synchronously before the page is cached.
    flushSync(() => {
      setView(null);
      setProof(null);
      setApproval(null);
      setResult("");
    });
  }), [path, filters]);

  function navigate(next) {
    if (sending.current) return;
    setProof(null);
    setApproval(null);
    setResult("");
    setView(null);
    setPath(next);
  }

  function filter(next) {
    if (sending.current) return;
    setFilters(next);
    navigate([null]);
  }

  function removePublished(id) {
    setView(value => value?.page ? { ...value, page: {
      ...value.page, incidents: value.page.incidents.filter(item => item.id !== id)
    }} : value);
  }

  async function verify() {
    if (sending.current || !canCheck || document.hidden || current.signal.aborted) return;
    const id = draft.incidentId;
    sending.current = true;
    setBusy("checking");
    setApproval(null);
    setResult("");
    try {
      const receipt = await checkReportReceipt(id, fetch, globalThis, current.signal);
      if (current.signal.aborted || document.hidden) return;
      if (receipt.kind === "exists" || receipt.kind === "pending") {
        setProof({ signal: current.signal, incidentId: id, kind: receipt.kind });
        setUnconfirmed(previous => {
          const next = new Set(previous);
          next.delete(id);
          return next;
        });
        if (receipt.kind === "exists") {
          removePublished(id);
          const date = new Date(receipt.publishedAt).toLocaleString("fr-CA", {
            timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short"
          });
          setResult("Un rapport a été publié le " + date + " (heure de Montréal). Son contenu peut différer de votre brouillon, qui reste dans cet onglet.");
        } else {
          setResult(needsCheck
            ? "Aucun rapport trouvé pour le moment. La première tentative peut encore aboutir. Vérifiez la liste et relisez le texte avant tout nouvel envoi."
            : "Accès au brouillon vérifié. Retrouvez l’incident dans la liste avant toute publication.");
        }
      } else if (receipt.kind === "denied") {
        setProof(null);
        setView({ ...current, page: null, error: "Accès à l’incident non confirmé. Actualisez la liste." });
        setResult("Vérification refusée. Votre texte reste dans cet onglet.");
      } else {
        setResult("Vérification indisponible. Réessayez la vérification sans renvoyer le rapport.");
      }
    } finally {
      sending.current = false;
      setBusy(null);
    }
  }

  function edit(field, value) {
    if (sending.current || document.hidden || !current?.page || current.signal.aborted) return;
    if (field === "incidentId") {
      if (!choices.some(item => item.id === value)) return;
      if (draft.incidentId && value !== draft.incidentId && (draft.title || draft.body)) {
        if (!visible) {
          if (!window.confirm("Le brouillon masqué ne peut pas être transféré. Abandonner ce texte et commencer un nouveau rapport vide ?")) return;
          setDraft({ ...empty, incidentId: value });
          setProof(null);
          setApproval(null);
          setResult("");
          return;
        }
        if (!window.confirm("Conserver votre texte pour un autre incident ? Vérifiez le contenu avant de le publier.")) return;
      }
      setProof(null);
    } else if (!visible) return;
    setDraft(current => ({ ...current, [field]: value }));
    setApproval(null);
    setResult("");
  }

  async function submit(event) {
    event.preventDefault();
    if (sending.current || busy || document.hidden) return;
    const payload = currentPublication(draft, approval, current, needsCheck);
    if (!payload || !event.currentTarget.reportValidity()) return;
    sending.current = true;
    setBusy("sending");
    setApproval(null);
    setResult("");
    try {
      const receipt = await publishReviewedReport(payload, fetch, globalThis, current.signal);
      if (current.signal.aborted) {
        // A POST may already have committed before the page was retired.
        setUnconfirmed(previous => new Set(previous).add(payload.incidentId));
        return;
      }
      if (receipt.kind === "exists") {
        removePublished(payload.incidentId);
        setResult("Un rapport existe déjà pour cet incident. Le brouillon reste dans cet onglet.");
        return;
      }
      if (receipt.kind === "denied") {
        setProof(null);
        setView({ ...current, page: null, error: "Impossible de confirmer l’accès à cet incident. Actualisez la liste." });
        setResult("Publication refusée. Votre texte reste dans cet onglet.");
        return;
      }
      if (receipt.kind === "oversize") {
        setResult("Rapport trop volumineux. Raccourcissez le titre ou le résumé, puis relisez le rapport. Votre texte reste dans cet onglet.");
        return;
      }
      if (receipt.kind === "invalid") {
        setResult("Publication refusée. Vérifiez le texte puis relisez le rapport.");
        return;
      }
      if (receipt.kind !== "confirmed") {
        setUnconfirmed(previous => new Set(previous).add(payload.incidentId));
        setResult("Publication non confirmée. Le brouillon reste dans cet onglet.");
        return;
      }
      removePublished(payload.incidentId);
      setProof(null);
      setDraft(empty);
      setResult("Rapport publié dans l’espace client de cette organisation.");
    } finally {
      sending.current = false;
      setBusy(null);
    }
  }

  return <section className={`publish-form ${styles.form}`} aria-labelledby="report-heading">
    <h3 id="report-heading">Publier un rapport au client</h3>
    <p className="muted">Rédigez uniquement le texte destiné au client. Gardez les observations internes, la position GPS et les renseignements personnels hors du rapport.</p>
    <form aria-label="Filtrer les incidents sans rapport" onSubmit={event => event.preventDefault()}>
      <fieldset disabled={!!busy} className={styles.filters}>
        <legend>Retrouver un incident sans rapport</legend>
        <div>
          <label>Date à Montréal
            <input type="date" min="0001-01-01" max="9999-12-31" value={filters.day || ""}
              onChange={event => filter({ ...filters, day: event.target.value || null })} />
          </label>
          <label>Catégorie
            <select value={filters.category || ""}
              onChange={event => filter({ ...filters, category: event.target.value || null })}>
              <option value="">Toutes les catégories</option>
              {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button type="button" className="button button-outline button-small"
            disabled={!filters.day && !filters.category} onClick={() => filter(allIncidents)}>Effacer les filtres</button>
        </div>
        <p>La liste se met à jour à chaque changement et au retour dans cet onglet.
          Le brouillon reste en mémoire. Relisez-le après chaque actualisation avant de publier.</p>
      </fieldset>
    </form>
    <form onSubmit={submit} autoComplete="off" method="post" action="/api/supervision/reports" aria-labelledby="report-heading">
    <fieldset disabled={!!busy}>
      <div className={styles.paging} role="group" aria-label="Incidents sans rapport client">
        {current?.error && <button type="button" className="button button-outline button-small"
          onClick={() => navigate([...path])}>Réessayer la lecture de cette page</button>}
        <button type="button" className="button button-outline button-small"
          disabled={!current} onClick={() => navigate([null])}>Actualiser depuis le début</button>
        <button type="button" className="button button-outline button-small"
          disabled={!current || path.length < 2} onClick={() => navigate(path.slice(0, -1))}>Précédents</button>
        <button type="button" className="button button-outline button-small"
          disabled={!current?.page?.nextCursor} onClick={() => navigate([...path, current.page.nextCursor])}>Suivants</button>
      </div>
      {current?.error ? <p role="alert" className="form-error">{current.error}</p> :
        <p role="status">{!current ? "Consultation des incidents sans rapport…"
          : choices.length ? "Incidents sans rapport client · page " + path.length + " · " + choices.length +
            (choices.length === 1 ? " résultat" : " résultats")
          : filters.day || filters.category ? "Aucun incident sans rapport sur cette page pour les filtres choisis."
          : "Aucun incident sans rapport sur cette page."}</p>}
      <label>Incident concerné (heure de Montréal)
        <select name="incidentId" required disabled={!choices.length} value={selected ? draft.incidentId : ""}
          onChange={event => edit("incidentId", event.target.value)}>
          <option value="" disabled>{choices.length ? "Choisir un incident" : "Aucun incident disponible"}</option>
          {choices.map(item => <option key={item.id} value={item.id}>{describe(item)}</option>)}
        </select>
      </label>
      {selected && <aside className={styles.internal} aria-label="Note interne">
        <strong>Observation interne · réservée à la supervision</strong>
        <p>{selected.summary}</p>
      </aside>}
      {!visible && draft.incidentId && <p role="status">Brouillon masqué. Votre texte reste dans cet onglet.
        Retrouvez le même incident dans la liste ou vérifiez son accès après le chargement.</p>}
      {!draft.incidentId && <p className="muted">Choisissez un incident pour commencer la rédaction.</p>}
      {missing && visible && <p role="status">Le brouillon est accessible. Sa publication exige que l’incident figure dans la liste.</p>}
      {visible && <>
      <label>Titre du rapport (5 à 140 caractères)
        <input name="title" value={draft.title} minLength={5} maxLength={140} required
          aria-invalid={!!titleError} aria-describedby={description("title", titleError ? "report-title-error" : sizeHint)}
          onChange={event => edit("title", event.target.value)} />
      </label>
      {titleError && <p id="report-title-error" role="status" className="form-error">{titleError}</p>}
      <label>Résumé pour le client (40 à 5 000 caractères)
        <textarea name="body" value={draft.body} minLength={40} maxLength={5000} rows={5} required
          aria-invalid={!!bodyError} aria-describedby={description("body", bodyError ? "report-body-error" : sizeHint)}
          onChange={event => edit("body", event.target.value)} />
      </label>
      {bodyError && <p id="report-body-error" role="status" className="form-error">{bodyError}</p>}
      {copied.length > 0 && <aside className={styles.warning} aria-label="Confidentialité du rapport">
        <p id="report-note-warning" role="status" aria-atomic="true">
          L’observation interne figure en entier dans {copied.length === 2
            ? "le titre et le résumé" : copied[0] === "title" ? "le titre" : "le résumé"} du rapport destiné au client.
          Reformulez le passage pour protéger les renseignements internes.
        </p>
        {copied.map(field => <button key={field} type="button" className="button button-outline button-small"
          onClick={event => event.currentTarget.form.elements.namedItem(field)?.focus()}>
          {field === "title" ? "Revoir le titre" : "Revoir le résumé"}
        </button>)}
      </aside>}
      {!preview && selected && !titleError && !bodyError && <p className="muted">
        L’aperçu apparaît une fois le titre et le résumé complets. Les espaces au début et à la fin ne comptent pas.
      </p>}
      {size && <p id="report-size" className={oversized ? "form-error" : "muted"}>
        Taille de l’envoi · {size.bytes.toLocaleString("fr-CA")} sur {size.limit.toLocaleString("fr-CA")} octets
        {oversized && <> · {size.excess.toLocaleString("fr-CA")} {size.excess === 1 ? "octet" : "octets"} de trop</>}
      </p>}
      {oversized && <p id="report-limit" role="alert" className="form-error">
        Limite de transmission dépassée. Raccourcissez le titre ou le résumé avant de confirmer la publication.
      </p>}
      {preview && <section aria-labelledby="report-preview" className={styles.preview}>
        <h4 id="report-preview" className="section-kicker">APERÇU CLIENT</h4>
        <strong>{preview.title}</strong>
        <p>{preview.body}</p>
      </section>}
      </>}
      {canCheck && <div className={styles.recovery}>
        <p>Seule la référence de l’incident sera transmise pour vérifier l’accès et la présence d’un rapport.</p>
        <button className="button button-outline button-small" type="button" onClick={verify}>
          {needsCheck ? "Vérifier sans renvoyer le rapport" : "Vérifier l’accès au brouillon"}
        </button>
      </div>}
      <label className="publish-consent">
        <input type="checkbox" name="reviewed" required disabled={!preview || oversized || needsCheck} checked={approved}
          aria-describedby={copied.length ? "report-note-warning" : undefined}
          onChange={event => setApproval(event.target.checked && !document.hidden && current?.page && !current.signal.aborted
            ? { draft, signal: current.signal } : null)} />
        <span>J’ai vérifié l’incident choisi et relu le titre et le résumé de l’aperçu. Je confirme leur publication dans l’espace client de cette organisation.</span>
      </label>
      <button className="button button-primary" disabled={!approved || !!busy} type="submit">
        {busy === "sending" ? "Publication…" : "Publier au client ↗"}
      </button>
    </fieldset>
    <p role="status" aria-atomic="true">{busy === "checking" ? "Vérification en cours…" :
      busy === "sending" ? "Publication en cours…" : result}</p>
    </form>
  </section>;
}
