"use client";

import { useState } from "react";
import styles from "./guide.module.css";

// Uncontrolled checkboxes still work without scripts. No form, names or
// request handlers are needed to check items off this list.
export default function Checklist({ title, steps, label, progress }) {
  const [checked, setChecked] = useState(null);
  return <fieldset className={styles.checks} onChange={event => {
    setChecked(Array.from(event.currentTarget.elements).filter(input => input.checked).length);
  }}>
    <legend>{label} · {title}</legend>
    {steps.map(step => <label key={step}>
      <input type="checkbox" autoComplete="off" /><span>{step}</span>
    </label>)}
    <span role="status" aria-atomic="true" className={styles.progress}>
      {checked !== null && <>{progress} · {checked} / {steps.length}</>}
    </span>
  </fieldset>;
}
