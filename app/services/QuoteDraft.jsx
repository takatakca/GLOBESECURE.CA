"use client";

import { useEffect, useId, useRef, useState } from "react";
import { quoteDraft } from "../../lib/quote-draft.mjs";
import styles from "./catalog.module.css";

export default function QuoteDraft({ plan, copy }) {
  const id = useId();
  const output = useRef(null);
  const [ready, setReady] = useState(false);
  const [topics, setTopics] = useState([]);
  const [selected, setSelected] = useState(false);
  const draft = quoteDraft(plan, topics);
  useEffect(() => { setReady(true); }, []);

  function choose(index, checked) {
    setSelected(false);
    setTopics(current => {
      if (current.includes(index) === checked) return current;
      return checked ? [...current, index] : current.filter(item => item !== index);
    });
  }

  // Selection is local. Only the visitor can copy, edit or submit a message.
  function selectText() {
    const field = output.current;
    field.focus();
    field.select();
    setSelected(field.selectionStart === 0 && field.selectionEnd === field.value.length);
  }

  return <section className={styles.draft} aria-labelledby="quote-draft" data-quote-draft="true">
    <div className={`container ${styles.columns}`}>
      <div>
        <h2 id="quote-draft" tabIndex={-1}>{copy.title}</h2>
        <p>{copy.help}</p>
        <fieldset hidden={!ready} disabled={!ready}>
          <legend>{copy.legend}</legend>
          {plan.topics.map(({ label }, index) => <label key={label}>
            <input type="checkbox" autoComplete="off" checked={topics.includes(index)}
              onChange={event => choose(index, event.target.checked)} />
            {label}
          </label>)}
        </fieldset>
      </div>
      <div className={styles.message}>
        {plan.lang !== "fr" && <>
          <h3>{copy.meaning}</h3>
          <p className={styles.translation}>{draft.local}</p>
        </>}
        <label htmlFor={id}>{copy.output}</label>
        <textarea id={id} ref={output} lang="fr" rows={8} readOnly spellCheck={false}
          value={draft.french} aria-describedby={id + "-hint"} onBlur={() => setSelected(false)}
          onSelect={event => {
            const field = event.currentTarget;
            setSelected(field.selectionStart === 0 && field.selectionEnd === field.value.length);
          }} />
        <p id={id + "-hint"}>{copy.privacy}</p>
        <div hidden={!ready}>
          <button type="button" className="button button-outline" onClick={selectText}>{copy.select}</button>
          <div className={styles.selectionStatus} role="status" aria-atomic="true">
            {selected ? copy.selected : copy.count + " · " + topics.length}
          </div>
        </div>
      </div>
    </div>
  </section>;
}
