"use client";
import { useEffect, useRef, useState } from "react";
import { SiteNavigation, useSiteDirectory } from "./SiteDirectory";
import { saveSite } from "../../lib/site-receipt.mjs";

const messages = {
  invalid: "Vérifiez le nom et la ville du site.",
  denied: "Accès à la gestion des sites refusé.",
  duplicate: "Un site porte déjà ce nom dans votre organisation. Vérifiez le répertoire.",
  missing: "Le site est introuvable ou son état a déjà changé. Vérifiez le répertoire.",
};

export default function SiteManager({ onChanged }) {
  const directory = useSiteDirectory("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [review, setReview] = useState(null);
  const writing = useRef(null);
  const locked = busy || !!review;
  useEffect(() => () => writing.current?.abort(), []);

  async function send(method, body) {
    if (locked || writing.current) return;
    const controller = new AbortController();
    writing.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const outcome = await saveSite(method, body, controller.signal);
      if (controller.signal.aborted) return;
      const creating = method === "POST";
      if (outcome === "saved") {
        if (creating) setFormKey(value => value + 1);
        setMessage(creating ? "Site enregistré." : "État du site mis à jour.");
      } else if (outcome === "uncertain") {
        setReview({ name: body.name.trim(), action: creating ? "Création" : body.active ? "Désactivation" : "Réactivation" });
      } else {
        setMessage(messages[outcome] || "Modification refusée.");
        if (outcome !== "missing" && outcome !== "duplicate") return;
      }
      // A refresh error must not turn a confirmed change into a failed write.
      if (creating) directory.first();
      else directory.navigate(directory.path);
      onChanged?.();
    } finally {
      if (writing.current === controller) writing.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.reportValidity()) send("POST", Object.fromEntries(new FormData(form)));
  }

  return <section className="assignment-panel" aria-label="Gestion des sites">
    <div className="supervision-head"><div><span className="section-kicker">GESTION DES SITES</span><h2>Lieux sécurisés</h2></div></div>
    <p className="muted">Sites de votre organisation uniquement. L’adresse précise et les procédures sensibles ne sont pas collectées dans ce module.</p>
    <form key={formKey} className="assignment-form" method="post" onSubmit={create}>
      <label>Nom du site *<input name="name" disabled={locked} required minLength="3" maxLength="140" placeholder="Édifice, événement ou lieu" /></label>
      <label>Ville (facultatif)<input name="city" disabled={locked} maxLength="120" placeholder="Montréal" /></label>
      <button type="submit" className="button button-primary" disabled={locked}>{busy ? "Enregistrement…" : "Ajouter le site ↗"}</button>
    </form>
    {message && <p role="status" className="shift-message">{message}</p>}
    {review && <div>
      <p role="alert" className="form-error">
        {review.action} du site « {review.name} » non confirmée. L’opération a pu être enregistrée.
        Vérifiez le site dans le répertoire avant de reprendre. Aucun renvoi automatique.
      </p>
      <button type="button" className="button button-outline button-small" disabled={!directory.page || busy}
        onClick={() => setReview(null)}>J’ai vérifié le répertoire, reprendre sans envoyer</button>
    </div>}
    <h3>Répertoire de votre organisation</h3>
    <SiteNavigation label="Tous les sites" directory={directory} busy={busy} />
    <div className="assignment-list">
      {directory.page?.sites.map(site => <article key={site.id}>
        <span className="section-kicker">{site.active ? "ACTIF" : "INACTIF"}</span>
        <h3>{site.name}</h3>{site.city && <p>{site.city}</p>}
        <button type="button" className="button button-outline button-small" disabled={locked}
          onClick={() => send("PATCH", site)}>
          {site.active ? "Désactiver" : "Réactiver"}
        </button>
      </article>)}
      {directory.page?.sites.length === 0 && <p className="muted">Aucun site sur cette page.</p>}
    </div>
  </section>;
}
