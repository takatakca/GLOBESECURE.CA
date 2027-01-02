"use client";
import { useEffect, useId, useRef, useState } from "react";
import { advanceIntakeField, fieldLimits, fieldTooLong } from "../lib/intake-fields.mjs";

// A browser-enforced maxlength can turn a pasted address into a different,
// valid recipient. Keep the original value editable and store only a flag.
export default function IntakeField({ name, label, type = "text", autoComplete, required = false }) {
  const id = useId();
  const field = useRef(null);
  const [over, setOver] = useState(false);
  const limit = fieldLimits[name];
  const warning = name === "email"
    ? `Vérifiez l’adresse complète. La limite est de ${limit} caractères.`
    : `Limitez ce champ à ${limit} caractères, hors espaces au début et à la fin.`;

  useEffect(() => {
    const input = field.current;
    function measure() {
      const tooLong = fieldTooLong(name, input.value);
      input.setCustomValidity(tooLong ? warning : "");
      setOver(tooLong);
    }
    measure();
    input.addEventListener("input", measure);
    input.addEventListener("change", measure);
    input.addEventListener("focus", measure);
    window.addEventListener("pageshow", measure);
    return () => {
      input.removeEventListener("input", measure);
      input.removeEventListener("change", measure);
      input.removeEventListener("focus", measure);
      window.removeEventListener("pageshow", measure);
    };
  }, [name, warning]);

  return <label htmlFor={id}>
    <span id={id + "-label"}>{label}{required ? " *" : ""}</span>
    <input id={id} ref={field} name={name} type={type} autoComplete={autoComplete} required={required}
      enterKeyHint="next" onKeyDown={advanceIntakeField}
      data-field-limit={limit} aria-labelledby={id + "-label"} aria-describedby={id + "-warning"} />
    <span id={id + "-warning"} className="field-warning" role="status" aria-atomic="true">
      {over ? warning : ""}
    </span>
  </label>;
}
