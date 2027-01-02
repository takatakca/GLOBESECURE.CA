"use client";
import { useEffect, useId, useRef, useState } from "react";
import { messageAnnouncement, messageLimits, messageProgress } from "../lib/message-length.mjs";
import styles from "./message-field.module.css";

export default function MessageField({ kind, label, placeholder, className }) {
  const id = useId();
  const field = useRef(null);
  const { min, max } = messageLimits[kind];
  const [progress, setProgress] = useState(() => messageProgress(kind, ""));
  const { missing, remaining } = progress;

  useEffect(() => {
    function restore() {
      if (field.current) setProgress(messageProgress(kind, field.current.value));
    }
    restore();
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [kind]);

  function update(event) {
    setProgress(messageProgress(kind, event.currentTarget.value));
  }

  return <div className={className}>
    <label htmlFor={id}>{label} *</label>
    <span id={id + "-limits"} className={styles.hint}>
      {min} à {max} caractères. Les espaces au début et à la fin ne comptent pas pour le minimum.
    </span>
    <textarea id={id} ref={field} name="message" rows="5" required
      minLength={min} maxLength={max} placeholder={placeholder}
      aria-describedby={id + "-limits"} onInput={update} onFocus={update} />
    <div className={styles.progress}>
      <span>{missing === 0 ? "Minimum atteint" : remaining < missing
        ? "Retirez des espaces au début ou à la fin pour compléter le message."
        : `Encore ${missing} caractère${missing === 1 ? "" : "s"} pour le minimum`}</span>
      <span>{remaining === 0 ? "Limite atteinte" : remaining === 1
        ? "1 caractère restant" : `${remaining} caractères restants`}</span>
    </div>
    <span className={styles.announcement} role="status" aria-atomic="true">
      {messageAnnouncement(kind, progress)}
    </span>
  </div>;
}
