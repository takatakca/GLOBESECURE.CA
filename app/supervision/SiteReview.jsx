"use client";
import { useEffect, useId, useRef, useState } from "react";
import { fetchSiteReview } from "../../lib/site-review.mjs";
import styles from "./assignment-review.module.css";

const button = "button button-outline button-small";
const labels = [["name", "Nom"], ["city", "Ville"], ["active", "État"]];
function display(value) {
  if (typeof value === "boolean") return value ? "Actif" : "Inactif";
  return value || "Non précisée";
}

export default function SiteReview({ review, directoryReady, onResume, onDenied }) {
  const title = useId();
  const heading = useRef(null);
  const pending = useRef(null);
  const [result, setResult] = useState(null);
  const loading = result?.loading;
  const site = result?.data?.site;

  useEffect(() => {
    heading.current?.focus();
    function hide() {
      if (!document.hidden) return;
      pending.current?.abort();
      setResult(null);
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      pending.current?.abort();
    };
  }, []);

  function compare() {
    if (pending.current || document.hidden) return;
    const owner = new AbortController();
    pending.current = owner;
    setResult({ loading: true });
    function finish(data) {
      if (owner.signal.aborted) return;
      owner.abort();
      if (data?.denied) return onDenied();
      setResult({ data });
    }
    const timer = window.setTimeout(() => finish(null), 15000);
    owner.signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      pending.current = null;
    }, { once: true });
    fetchSiteReview(review.lookup, owner.signal).then(finish, () => finish(null));
  }

  return <section className={styles.review} aria-labelledby={title}>
    <h3 id={title} ref={heading} tabIndex={-1}>
      {review.duplicate ? "Nom de site déjà utilisé" : review.action + " du site non confirmée"}
    </h3>
    {review.duplicate
      ? <p role="alert">Création refusée. Un site de votre organisation porte déjà ce nom, même si les majuscules diffèrent.
          Comparez les renseignements ou corrigez le nom.</p>
      : <p role="alert">L’opération a pu être enregistrée. Vérifiez le site avant de reprendre.
          Aucune modification ne sera renvoyée automatiquement.</p>}
    <dl className={styles.details}>
      {labels.map(([key, label]) => <div key={key}>
        <dt>{label}{site && site[key] !== review.expected[key] && <strong> · écart</strong>}</dt>
        <dd><span>Demandé · {display(review.expected[key])}</span>
          {site && <strong>Au répertoire · {display(site[key])}</strong>}</dd>
      </div>)}
    </dl>
    <div role="status">
      {loading && "Consultation du site…"}
      {result && !loading && !result.data && "Consultation impossible. Réessayez la lecture ou vérifiez le répertoire."}
      {site === null && (review.duplicate
        ? "Aucun site correspondant au moment de la lecture. Vérifiez le répertoire."
        : "Aucun site correspondant au moment de la lecture. L’opération peut encore être en cours.")}
      {site && (review.duplicate
        ? "Cette demande de création n’a pas modifié le site existant."
        : "Le répertoire indique l’état lors de la lecture. Il ne confirme pas quelle demande a produit cet état.")}
    </div>
    <div className={styles.actions}>
      <button type="button" className={button} disabled={loading} onClick={compare}>
        {result ? "Relire ce site" : "Comparer avec le répertoire"}
      </button>
      <button type="button" className={button} disabled={!review.duplicate && (loading || !directoryReady)} onClick={onResume}>
        {review.duplicate ? "Revenir au nom sans envoyer" : "J’ai vérifié le répertoire, reprendre sans envoyer"}
      </button>
    </div>
  </section>;
}
