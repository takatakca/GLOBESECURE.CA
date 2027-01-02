"use client";
import { useRef, useState } from "react";
import { SiteNavigation, useSiteDirectory } from "./SiteDirectory";
import { validSiteId } from "../../lib/sites.mjs";

export default function SiteManager({ onChanged }) {
  const directory = useSiteDirectory("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [formKey, setFormKey] = useState(0);
  const writing = useRef(false);

  async function send(method, body) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/supervision/sites", {
        method, credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Modification refusée.");
        return;
      }
      const creating = method === "POST";
      if (!validSiteId(data?.site?.id) || (creating ? response.status !== 201 :
        data.site.id !== body.id || data.site.active !== body.active)) throw new Error();
      if (creating) setFormKey(value => value + 1);
      setMessage(creating ? "Site enregistré." : "État du site mis à jour.");
      // A refresh error must not turn a confirmed change into a failed write.
      if (creating) directory.first();
      else directory.navigate(directory.path);
      onChanged?.();
    } catch {
      setMessage("Opération non confirmée. Vérifiez la liste avant de réessayer.");
    } finally {
      writing.current = false;
      setBusy(false);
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
      <label>Nom du site *<input name="name" disabled={busy} required minLength="3" maxLength="140" placeholder="Édifice, événement ou lieu" /></label>
      <label>Ville (facultatif)<input name="city" disabled={busy} maxLength="120" placeholder="Montréal" /></label>
      <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Enregistrement…" : "Ajouter le site ↗"}</button>
    </form>
    {message && <p role="status" className="shift-message">{message}</p>}
    <h3>Répertoire de votre organisation</h3>
    <SiteNavigation label="Tous les sites" directory={directory} busy={busy} />
    <div className="assignment-list">
      {directory.page?.sites.map(site => <article key={site.id}>
        <span className="section-kicker">{site.active ? "ACTIF" : "INACTIF"}</span>
        <h3>{site.name}</h3>{site.city && <p>{site.city}</p>}
        <button type="button" className="button button-outline button-small" disabled={busy}
          onClick={() => send("PATCH", { id: site.id, action: "setActive", active: !site.active })}>
          {site.active ? "Désactiver" : "Réactiver"}
        </button>
      </article>)}
      {directory.page?.sites.length === 0 && <p className="muted">Aucun site sur cette page.</p>}
    </div>
  </section>;
}
