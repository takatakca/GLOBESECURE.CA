"use client";
import { useEffect, useRef, useState } from "react";

const firstPage = (term = "") => ({ term, path: [null] });
const button = "button button-outline button-small";
const controls = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 };

export default function ClientReports() {
  const input = useRef(null);
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState("");
  const [query, setQuery] = useState(() => firstPage());
  const [result, setResult] = useState(null);
  const { term, path } = query;
  // Refreshes also get a new identity, even when the title and cursor are unchanged.
  const current = result?.query === query ? result : null;
  const page = current?.page;

  useEffect(() => {
    const controller = new AbortController();
    const after = query.path.at(-1);
    const url = "/api/client/reports" + (after ? "?after=" + encodeURIComponent(after) : "");
    const headers = query.term ? { "X-Report-Title": encodeURIComponent(query.term) } : {};
    fetch(url, { headers, signal: controller.signal, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !Array.isArray(data?.reports)) {
          setResult({ query, error: data?.error || "Rapports indisponibles." });
        } else setResult({ query, page: data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ query, error: "Impossible de charger les rapports. Réessayez." });
      });
    return () => controller.abort();
  }, [query]);

  function search(event) {
    event.preventDefault();
    const title = typed.trim().normalize("NFC");
    const malformed = /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(typed);
    if (malformed || [...title].length > 140) {
      setInvalid(malformed ? "Retirez les sauts de ligne ou les caractères non valides." : "Limitez la recherche à 140 caractères.");
      input.current.focus();
      return;
    }
    setInvalid("");
    setQuery(firstPage(title));
  }
  function clear() {
    setTyped("");
    setInvalid("");
    setQuery(firstPage());
    input.current.focus();
  }

  return <section aria-labelledby="reports-heading">
    <span className="section-kicker">RAPPORTS APPROUVÉS</span>
    <h2 id="reports-heading">Documents publiés</h2>
    <form className="assignment-form" role="search" aria-label="Rapports publiés" onSubmit={search} autoComplete="off">
      <label>Rechercher dans les titres
        <input ref={input} type="search" value={typed} autoComplete="off" spellCheck={false}
          aria-invalid={Boolean(invalid)} aria-describedby={invalid ? "report-error" : "report-hint"}
          onChange={event => { setTyped(event.target.value); setInvalid(""); }} />
      </label>
      <div style={{ ...controls, alignSelf: "end" }}>
        <button className="button button-primary" type="submit">Rechercher</button>
        <button className={button} type="button" onClick={clear}>Effacer le filtre</button>
      </div>
    </form>
    <p id="report-hint" className="muted">Saisissez jusqu’à 140 caractères. La recherche tient compte des accents et ignore les majuscules.</p>
    {invalid && <p id="report-error" className="form-error" role="alert">{invalid}</p>}
    <p style={{ overflowWrap: "anywhere" }}>{term ? <>Titres contenant « <strong>{term}</strong> »</> : "Tous les titres"}</p>
    <nav style={controls} aria-label="Pages des rapports">
      <button className={button} type="button" disabled={!current || path.length === 1} onClick={() => setQuery(firstPage(term))}>Première page</button>
      <button className={button} type="button" disabled={!current || path.length === 1} onClick={() => setQuery({ term, path: path.slice(0, -1) })}>Page précédente</button>
      <span role="status" aria-atomic="true">{!current ? "Chargement des rapports…" : "Page " + path.length}</span>
      <button className={button} type="button" disabled={!page?.next_after} onClick={() => setQuery({ term, path: [...path, page.next_after] })}>Page suivante</button>
      <button className={button} type="button" disabled={!current} onClick={() => setQuery({ ...query })}>{current?.error ? "Réessayer" : "Actualiser"}</button>
    </nav>
    {current?.error && <p role="alert" className="form-error">{current.error}</p>}
    <div className="client-report-grid" aria-busy={!current}>
      {page?.reports.map(item => <article key={item.id} style={{ overflowWrap: "anywhere" }}>
        <span><time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString("fr-CA")}</time></span>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
      </article>)}
      {page?.reports.length === 0 && <p role="status" className="muted">
        {path.length > 1 ? "Aucun rapport sur cette page." : term ? "Aucun titre ne correspond à votre recherche." : "Aucun rapport publié pour votre organisation."}
      </p>}
    </div>
  </section>;
}
