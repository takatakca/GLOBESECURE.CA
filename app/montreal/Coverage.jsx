"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { coverageHours, maxSchedules } from "../../lib/coverage-estimate.mjs";
import { estimateForRequest } from "../../lib/coverage-brief.mjs";
import styles from "./guide.module.css";

const fields = ["periods", "people", "minimum", "maximum"];

function RequestBrief({ copy, lang, brief }) {
  const id = useId();
  const field = useRef(null);
  const [selected, setSelected] = useState(false);
  function select() {
    const output = field.current;
    output.focus();
    output.select();
    setSelected(output.selectionStart === 0 && output.selectionEnd === output.value.length);
  }
  return <div className={styles.brief}>
    {lang !== "fr" && <details>
      <summary>{copy.meaning}</summary>
      <p>{brief.local}</p>
    </details>}
    <label htmlFor={id}>{copy.brief}</label>
    <p id={id + "-help"}>{copy.instructions}</p>
    <textarea ref={field} id={id} aria-describedby={id + "-help"} lang="fr" rows={6}
      value={brief.french} readOnly autoComplete="off" spellCheck={false}
      onBlur={() => setSelected(false)}
      onSelect={event => {
        const output = event.currentTarget;
        if (output.selectionStart || output.selectionEnd !== output.value.length) setSelected(false);
      }} />
    <button type="button" className="button button-outline" onClick={select}>{copy.select}</button>
    <span role="status" aria-atomic="true">{selected ? copy.selected : ""}</span>
  </div>;
}

// No form, named controls or shared state. The formula and worked example
// remain visible if scripts are unavailable.
export default function Coverage({ copy, lang }) {
  const id = useId();
  const inputs = useRef(new Map());
  const total = useRef(null);
  const nextKey = useRef(1);
  const focus = useRef(null);
  const [keys, setKeys] = useState([0]);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState(null);
  useEffect(() => {
    setReady(true);
    // History restoration may change individual fields without an input event.
    function clear() { setResult(null); }
    function restore(event) { if (event.persisted) clear(); }
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  // Focus after rendering so the control already has its updated legend,
  // error text and aria-describedby. Row keys survive changes in position.
  useLayoutEffect(() => {
    if (result?.rows) total.current?.scrollIntoView({ block: "nearest" });
    if (focus.current === null) return;
    inputs.current.get(focus.current)?.focus();
    focus.current = null;
  }, [keys, result]);

  function add() {
    if (keys.length >= maxSchedules) return;
    const key = nextKey.current++;
    focus.current = key + "-periods";
    setResult(null);
    setKeys([...keys, key]);
  }

  function remove(index) {
    if (keys.length === 1) return;
    const remaining = keys.filter((_, i) => i !== index);
    focus.current = (remaining[index] ?? remaining.at(-1)) + "-periods";
    setResult(null);
    setKeys(remaining);
  }

  function calculate() {
    const rows = keys.map(key => Object.fromEntries(fields.map(field =>
      [field, inputs.current.get(key + "-" + field).value])));
    const next = estimateForRequest(rows, lang);
    if (next?.field) focus.current = keys[next.index] + "-" + next.field;
    setResult(next);
  }

  return <section className={"container " + styles.estimate} aria-labelledby="heures" data-coverage="true">
    <div>
      <h2 id="heures" tabIndex={-1}>{copy.title}</h2>
      <p>{copy.note}</p>
      <p className={styles.formula}>{copy.formula}</p>
      <p>{copy.example}</p>
      <p>{copy.schedules}</p>
    </div>
    <fieldset hidden={!ready} disabled={!ready} aria-labelledby="heures">
      <p id={id + "-hint"}>{copy.hint}</p>
      {keys.map((key, index) => <fieldset key={key} className={styles.schedule}>
        <legend>{copy.schedule} {index + 1}</legend>
        <div className={styles.figures}>
          {fields.map(field => {
            const refKey = key + "-" + field;
            const isTime = field === "minimum" || field === "maximum";
            const invalid = result?.index === index && result.field === field;
            return <label key={field}>
              {copy[field]}
              <input ref={node => {
                if (node) inputs.current.set(refKey, node);
                else inputs.current.delete(refKey);
              }}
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
        {result?.index === index && <p role="alert" id={id + "-error"}>
          {copy.schedule} {index + 1} · {copy[result.field]} — {copy[result.reason]}
        </p>}
        {keys.length > 1 && <div className={styles.rowActions}>
          {result?.rows && <span>{copy.subtotal} <strong>{coverageHours(result.rows[index], lang)}</strong></span>}
          <button type="button" onClick={() => remove(index)}>{copy.remove} {index + 1}</button>
        </div>}
      </fieldset>)}
      <div className={styles.scheduleActions}>
        {keys.length < maxSchedules
          ? <button className="button button-outline" type="button" onClick={add}>{copy.add}</button>
          : <span>{copy.limit}</span>}
        <button className="button button-primary" type="button" onClick={calculate}>{copy.calculate}</button>
      </div>
      <div className={styles.total} ref={total} role="status" aria-atomic="true">
        {result?.rows && <>{copy.total} <strong>{coverageHours(result, lang)}</strong></>}
      </div>
      {result?.brief && <RequestBrief copy={copy} lang={lang} brief={result.brief} />}
    </fieldset>
  </section>;
}
