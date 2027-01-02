"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { canFindPassages, passageIndex, reportPassages } from "../../lib/report-passages.mjs";
import styles from "./report-reader.module.css";

// Mounted only while this one publication is open. No form submission,
// query parameter, persistent state or request is needed to move through it.
export default function ReportPassages({ body }) {
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState(null);
  const field = useRef(null);
  const mark = useRef(null);
  const hint = useId();
  const hit = search?.hits[search.index];
  const count = search?.hits.length ?? 0;

  useLayoutEffect(() => {
    if (hit) mark.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [hit, search]);

  function move(direction) {
    if (!term.trim()) return;
    const hits = search?.hits ?? reportPassages(body, term);
    setSearch({ hits, index: passageIndex(search?.index ?? -1, hits.length, direction) });
  }
  function clear() {
    setTerm("");
    setSearch(null);
    field.current?.focus();
  }
  function keyDown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && term) {
      event.preventDefault();
      clear();
    } else if (event.key === "Enter" && event.target === field.current) {
      event.preventDefault();
      move(event.shiftKey ? -1 : 1);
    }
  }

  return <>
    {!canFindPassages && <p className={styles.hint}>Utilisez la recherche de votre navigateur pour retrouver un passage.</p>}
    {canFindPassages && <div role="search" aria-label="Texte du rapport ouvert"
      className={styles.find} onKeyDown={keyDown}>
      <label>Rechercher dans ce rapport
        <input type="search" ref={field} value={term} aria-describedby={hint}
          autoComplete="off" spellCheck={false} autoCapitalize="none" autoCorrect="off"
          onChange={event => { setTerm(event.target.value); setSearch(null); }} />
      </label>
      <div className={styles.findButtons}>
        <button type="button" disabled={!term.trim()} onClick={() => move(1)}>
          {search ? "Suivant" : "Trouver"}
        </button>
        <button type="button" disabled={!term.trim()} onClick={() => move(-1)}>Précédent</button>
        <button type="button" disabled={!term} onClick={clear}>Effacer</button>
      </div>
      <span id={hint}>Recherche locale · Entrée pour avancer, Maj + Entrée pour reculer.</span>
      <span role="status" aria-atomic="true">
        {search && (hit ? `Passage ${search.index + 1} sur ${count}` : "Aucun passage trouvé.")}
      </span>
    </div>}
    <p dir="auto">{hit ? <>
      {body.slice(0, hit.start)}
      <mark ref={mark} className={styles.hit}>{body.slice(hit.start, hit.end)}</mark>
      {body.slice(hit.end)}
    </> : body}</p>
    {search && <button type="button" className="button button-outline button-small"
      onClick={() => field.current?.focus()}>Revenir à la recherche</button>}
  </>;
}
