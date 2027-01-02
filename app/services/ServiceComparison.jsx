"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { chooseService } from "../../lib/comparison-pair.mjs";
import styles from "./comparison.module.css";

export default function ServiceComparison({ lang, options, copy }) {
  const id = useId();
  const [ready, setReady] = useState(false);
  const [pair, setPair] = useState(["entreprises", "commerces"]);
  useEffect(() => setReady(true), []);
  const selected = pair.map(key => options.find(item => item.key === key));

  function choose(index, key) {
    setPair(previous => chooseService(options, previous, index, key));
  }

  return <details className={`container ${styles.compare}`} data-service-comparison="true">
    <summary>{copy.title}<span aria-hidden="true" /></summary>
    <div className={styles.body}>
      <p id={id + "-hint"}>{ready ? copy.prompt : copy.example}</p>
      <div className={styles.columns} hidden={!ready}>
        {pair.map((value, index) => <label key={copy.labels[index]}>
          {copy.labels[index]}
          <select value={value} disabled={!ready} autoComplete="off"
            aria-describedby={id + "-hint"} aria-controls={id + "-" + index}
            onChange={event => choose(index, event.currentTarget.value)}>
            {options.map(item => <option key={item.key} value={item.key} disabled={item.key === pair[1 - index]}>
              {item.label}
            </option>)}
          </select>
        </label>)}
      </div>
      <span className={styles.status} role="status" aria-atomic="true">
        {copy.comparing} · {selected[0].label} · {selected[1].label}
      </span>
      <div className={styles.columns}>
        {selected.map((service, index) => <article key={index} id={id + "-" + index}
          aria-labelledby={id + "-title-" + index}>
          <h2 id={id + "-title-" + index}>{service.label}</h2>
          <p>{service.summary}</p>
          <h3>{copy.scope}</h3>
          <ul>{service.points.map(point => <li key={point}>{point}</li>)}</ul>
          <h3>{copy.prepare}</h3>
          <p>{service.prepare}</p>
          <div className={styles.links}>
            <Link href={service.href} hrefLang={lang} prefetch={false}
              aria-label={copy.detail + " · " + service.label}>{copy.detail} <span aria-hidden="true">↗</span></Link>
            <Link href={service.href + "#quote-draft"} hrefLang={lang} prefetch={false}
              aria-label={copy.request + " · " + service.label}>{copy.request} <span aria-hidden="true">↗</span></Link>
          </div>
        </article>)}
      </div>
    </div>
  </details>;
}
