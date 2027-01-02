"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { journalMatches, shiftJournalUrl, validShiftJournal } from "../../lib/shift-incidents.mjs";

const labels = {
  access: "Accès", safety: "Sécurité", property: "Biens",
  medical: "Situation nécessitant une assistance", other: "Autre"
};

export default function ShiftIncidentJournal({ shiftId, draft, onShiftConflict }) {
  const [path, setPath] = useState([]);
  const [result, setResult] = useState(null);
  const conflict = useEffectEvent(() => onShiftConflict());
  useEffect(() => {
    let active = null;
    async function read() {
      active?.abort();
      active = null;
      setResult(null);
      if (document.hidden) return;
      const controller = new AbortController();
      active = controller;
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(shiftJournalUrl(shiftId, path), {
          cache: "no-store", signal: controller.signal
        });
        if (active !== controller || document.hidden) return;
        if (response.status === 409) {
          conflict();
          return;
        }
        if (response.status === 404) {
          setResult({ path, error: "Page indisponible. Revenez aux signalements récents." });
          return;
        }
        if (!response.ok) throw Error();
        const page = await response.json();
        if (active !== controller || document.hidden) return;
        if (controller.signal.aborted || !validShiftJournal(page, path)) throw Error();
        setResult({ path, page });
      } catch {
        if (active === controller && !document.hidden) {
          setResult({ path, error: "Lecture impossible. Actualisez pour vérifier vos signalements." });
        }
      } finally {
        clearTimeout(timeout);
        if (active === controller) active = null;
      }
    }
    read();
    document.addEventListener("visibilitychange", read);
    return () => {
      active?.abort();
      active = null;
      document.removeEventListener("visibilitychange", read);
    };
  }, [path, shiftId]);

  const current = result?.path === path ? result : null;
  const page = current?.page;
  return <section aria-label="Mes signalements du quart">
    <h4>Mes signalements du quart</h4>
    {draft && <p>Comparez le texte et l’heure. Un texte identique peut provenir d’un autre envoi.
      Un signalement récent peut aussi mettre un moment à apparaître.</p>}
    <nav className="shift-buttons" aria-label="Pages de mes signalements">
      <button type="button" className="button button-outline button-small" disabled={!current}
        onClick={() => setPath([])}>{path.length ? "Plus récents" : "Actualiser le journal"}</button>
      <button type="button" className="button button-outline button-small" disabled={!current || !path.length}
        onClick={() => setPath(path.slice(0, -1))}>Page précédente</button>
      <button type="button" className="button button-outline button-small" disabled={!page?.next_after}
        onClick={() => setPath([...path, page.next_after])}>Page suivante</button>
    </nav>
    {!current && <p role="status">Lecture du journal…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {page && <p role="status">Page {path.length + 1} · {page.incidents.length} sur cette page</p>}
    <div className="incidents-list">
      {page?.incidents.map(item => <article key={item.id}>
        <span>{labels[item.category]} · <time dateTime={item.created_at}>
          {new Date(item.created_at).toLocaleString("fr-CA")}
        </time></span>
        {journalMatches(item, draft) && <p><strong>Même catégorie et même texte que votre saisie</strong></p>}
        <p>{item.summary}</p>
      </article>)}
      {page && !page.incidents.length && <p>Aucun signalement sur cette page.</p>}
    </div>
  </section>;
}
