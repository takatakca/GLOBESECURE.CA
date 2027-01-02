"use client";

import { useEffect, useId, useRef, useState } from "react";
import { coverageHours, estimateCoverage } from "../../lib/coverage-estimate.mjs";
import styles from "./guide.module.css";

const fields = ["periods", "people", "minimum", "maximum"];

// No form, named controls or shared state. The formula and worked example
// remain visible if scripts are unavailable.
export default function Coverage({ copy, lang }) {
  const id = useId();
  const inputs = useRef({});
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState(null);
  useEffect(() => { setReady(true); }, []);

  function calculate() {
    const values = Object.fromEntries(fields.map(field => [field, inputs.current[field].value]));
    const next = estimateCoverage(values);
    setResult(next);
    if (next.field) inputs.current[next.field].focus();
  }

  return <section className={"container " + styles.estimate} aria-labelledby="heures" data-coverage="true">
    <div>
      <h2 id="heures" tabIndex={-1}>{copy.title}</h2>
      <p>{copy.note}</p>
      <p className={styles.formula}>{copy.formula}</p>
      <p>{copy.example}</p>
    </div>
    <fieldset hidden={!ready} disabled={!ready} aria-labelledby="heures">
      <div className={styles.figures}>
        {fields.map(field => {
          const isTime = field === "minimum" || field === "maximum";
          const invalid = result?.field === field;
          return <label key={field}>
            {copy[field]}
            <input ref={node => { inputs.current[field] = node; }}
              type="text" inputMode={isTime ? "decimal" : "numeric"} autoComplete="off"
              required={field !== "maximum"} aria-invalid={invalid}
              aria-describedby={invalid ? id + "-error" : isTime ? id + "-hint" : undefined}
              onInput={() => setResult(null)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  calculate();
                }
              }} />
          </label>;
        })}
      </div>
      <p id={id + "-hint"}>{copy.hint}</p>
      {result?.field && <p role="alert" id={id + "-error"}>{copy[result.field]} — {copy[result.reason]}</p>}
      <button className="button button-primary" type="button" onClick={calculate}>{copy.calculate}</button>
      <div className={styles.total} role="status" aria-atomic="true">
        {result && !result.field && <>{copy.total} <strong>{coverageHours(result, lang)}</strong></>}
      </div>
    </fieldset>
  </section>;
}
