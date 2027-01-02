"use client";
import { useEffect, useId, useRef, useState } from "react";
import { messageAnnouncement, messageLimits, messageProgress } from "../lib/message-length.mjs";
import styles from "./message-field.module.css";

function measure(kind, field) {
  const progress = messageProgress(kind, field.value);
  field.setCustomValidity(progress.excess ? messageAnnouncement(kind, progress) : "");
  return progress;
}

export default function MessageField({ kind, label, placeholder, className }) {
  const id = useId();
  const field = useRef(null);
  const { min, max } = messageLimits[kind];
  const [progress, setProgress] = useState(() => messageProgress(kind, ""));
  const { missing, remaining, excess } = progress;

  useEffect(() => {
    function restore() {
      if (field.current) setProgress(measure(kind, field.current));
    }
    restore();
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [kind]);

  function update(event) {
    setProgress(measure(kind, event.currentTarget));
  }

  return <div className={className}>
    <label htmlFor={id}>{label} *</label>
    <span id={id + "-limits"} className={styles.hint}>
      {min} à {max} caractères, hors espaces au début et à la fin.
      Certains émojis comptent pour plusieurs caractères.
    </span>
    <textarea id={id} ref={field} name="message" rows="5" required
      minLength={min} data-message-max={max} placeholder={placeholder}
      aria-describedby={id + "-limits " + id + "-progress"} onInput={update} onFocus={update} />
    <div id={id + "-progress"} className={styles.progress}>
      {excess > 0 ? <strong className="form-error">
        Retirez au moins {excess} caractère{excess === 1 ? "" : "s"} avant l’envoi.
      </strong> : <>
        <span>{missing === 0 ? "Minimum atteint"
          : `Encore ${missing} caractère${missing === 1 ? "" : "s"} pour le minimum`}</span>
        <span>{remaining === 0 ? "Limite atteinte" : remaining === 1
          ? "1 caractère restant" : `${remaining} caractères restants`}</span>
      </>}
    </div>
    <span className={styles.announcement} role="status" aria-atomic="true">
      {messageAnnouncement(kind, progress)}
    </span>
  </div>;
}
