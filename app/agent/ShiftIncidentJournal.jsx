"use client";
import { useLayoutEffect, useEffectEvent, useState } from "react";
import { journalMatches } from "../../lib/shift-incidents.mjs";
import { readIncidentJournal } from "../../lib/incident-exchange.mjs";
import { formatIncidentTime, matchesConfirmedIncident } from "../../lib/incident-receipt.mjs";
import { onAgentSuspend } from "../../lib/agent-visibility.mjs";

const labels = {
  access: "Accès", safety: "Sécurité", property: "Biens",
  medical: "Situation nécessitant une assistance", other: "Autre"
};

export default function ShiftIncidentJournal({ shiftId, draft, confirmed, onShiftConflict, onAccessDenied }) {
  const [path, setPath] = useState([]);
  const [category, setCategory] = useState("");
  const [result, setResult] = useState(null);
  const conflict = useEffectEvent(() => onShiftConflict());
  const deny = useEffectEvent(() => onAccessDenied());
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const detach = onAgentSuspend(() => {
      controller.abort();
      setResult({ path, shiftId, category, suspended: true });
    });
    async function read() {
      const value = await readIncidentJournal(shiftId, path, {
        signal, category: category || undefined
      }).catch(() => "unknown");
      if (signal.aborted || document.hidden) return;
      if (value === "denied") return deny();
      if (value === "shift") return conflict();
      if (value === "missing" || value === "unknown") {
        setResult({ path, shiftId, category, error: value === "missing"
          ? "Page indisponible. Revenez aux signalements récents."
          : "Lecture impossible. Actualisez pour vérifier vos signalements." });
        return;
      }
      setResult({ path, shiftId, category, page: value });
    }
    if (!signal.aborted) read();
    return () => { detach(); controller.abort(); };
  }, [path, shiftId, category]);

  function filter(next) {
    setCategory(next);
    setPath([]);
  }

  const current = result?.path === path && result.shiftId === shiftId && result.category === category ? result : null;
  const page = current?.page;
  const confirmedRow = page?.incidents.find(item => matchesConfirmedIncident(confirmed, shiftId, item));
  return <section aria-label="Mes signalements du quart">
    <h4>Mes signalements du quart</h4>
    <p>Les heures sont celles de Montréal, avec le décalage UTC.</p>
    {draft && <p>Comparez le texte et l’heure. Un texte identique peut provenir d’un autre envoi.
      Un signalement récent peut aussi mettre un moment à apparaître.</p>}
    {!current?.suspended && <>
      <label>Filtrer le journal par type
        <select value={category} onChange={event => filter(event.target.value)}>
          <option value="">Tous les types</option>
          {Object.entries(labels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      {draft && draft.category !== category && <button type="button" className="button button-outline button-small"
        onClick={() => filter(draft.category)}>Voir le type de mon envoi · {labels[draft.category]}</button>}
      {confirmed && category && category !== confirmed.category && <button type="button"
        className="button button-outline button-small" onClick={() => filter(confirmed.category)}>
        Le filtre exclut mon dernier envoi confirmé. Voir le type « {labels[confirmed.category]} »
      </button>}
    </>}
    {!current?.suspended && <nav className="shift-buttons" aria-label="Pages de mes signalements">
      <button type="button" className="button button-outline button-small" disabled={!current}
        onClick={() => setPath([])}>{path.length ? "Plus récents" : "Actualiser le journal"}</button>
      <button type="button" className="button button-outline button-small" disabled={!current || !path.length}
        onClick={() => setPath(path.slice(0, -1))}>Page précédente</button>
      <button type="button" className="button button-outline button-small" disabled={!page?.next_after}
        onClick={() => setPath([...path, page.next_after])}>Page suivante</button>
    </nav>}
    {!current && <p role="status">Lecture du journal…</p>}
    {current?.suspended && <p role="status">Journal masqué pendant votre absence. Votre saisie est conservée.</p>}
    {current?.suspended && <button type="button" className="button button-outline button-small"
      onClick={() => setPath([...path])}>Recharger cette page du journal</button>}
    {current?.error && <p role="alert">{current.error}</p>}
    {page && <p role="status">{labels[category] || "Tous les types"} · page {path.length + 1} · {page.incidents.length} sur cette page</p>}
    {page && confirmed && !confirmedRow && (!category || category === confirmed.category) &&
      <p>Votre dernier envoi confirmé ne figure pas sur cette page. Consultez les autres pages ou actualisez le journal.</p>}
    <div className="incidents-list">
      {page?.incidents.map(item => <article key={item.id}>
        <span>{labels[item.category]} · <time dateTime={item.created_at}>
          {formatIncidentTime(item.created_at)}
        </time></span>
        {item === confirmedRow && <p><strong>Dernier envoi confirmé dans cet onglet</strong></p>}
        {journalMatches(item, draft) && <p><strong>Même catégorie et même texte que l’envoi initial</strong></p>}
        <p>{item.summary}</p>
      </article>)}
      {page && !page.incidents.length && <p>{category && !path.length
        ? "Aucun signalement de ce type dans le quart en cours." : "Aucun signalement sur cette page."}</p>}
    </div>
  </section>;
}
