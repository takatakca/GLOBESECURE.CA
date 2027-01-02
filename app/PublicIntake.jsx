"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createSubmission } from "../lib/public-intake.mjs";

export default function PublicIntake({ endpoint, title, instructions, button, confirmation, children }) {
  const heading = useId();
  const feedback = useId();
  const mounted = useRef(false);
  const fieldsRef = useRef(null);
  const reviewing = useRef(false);
  const [submit] = useState(() => createSubmission(endpoint));
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  useEffect(() => {
    mounted.current = true;
    setState("ready");
    window.addEventListener("pagehide", submit.interrupt);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", submit.interrupt);
      submit.interrupt();
    };
  }, [submit]);

  useEffect(() => {
    if (state === "ready" && reviewing.current) {
      reviewing.current = false;
      fieldsRef.current?.querySelector('input[name="name"]')?.focus();
    }
  }, [state]);

  function review() {
    if (!submit.allowRetry()) return;
    reviewing.current = true;
    setState("ready");
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (state !== "ready" || !form.reportValidity()) return;
    // Capture before disabling the fieldset. Disabled fields are excluded
    // from native form data.
    const fields = new FormData(form);
    setError("");
    setState("sending");
    const result = await submit(fields);
    if (!result || !mounted.current) return;
    if (result.ok) setState("sent");
    else {
      setError(result.message);
      setState(result.uncertain ? "uncertain" : "ready");
    }
  }

  return <form className={endpoint === "/api/careers" ? "quote-form career-form" : "quote-form"}
    method="post" action={endpoint} aria-labelledby={heading} onSubmit={handleSubmit}>
    <h3 id={heading}>{title}</h3>
    {state !== "sent" && <p>{instructions}</p>}
    <p role="status" aria-atomic="true" className={state === "sent" ? "form-success" : undefined}>
      {state === "loading" && "Le formulaire nécessite JavaScript. Si les champs restent grisés, vérifiez son chargement avant de saisir vos renseignements."}
      {state === "sending" && "Transmission en cours…"}
      {state === "sent" && confirmation}
    </p>
    {state !== "sent" && <fieldset ref={fieldsRef} disabled={state !== "ready"} aria-labelledby={heading}>
      {children}
      <button className="button button-primary form-submit" type="submit">{button}</button>
    </fieldset>}
    {error && <p id={feedback} role="alert" className="form-error">{error}</p>}
    {state === "uncertain" && <button type="button" className="button button-outline form-submit"
      aria-describedby={feedback} onClick={review}>Revoir ma demande sans l’envoyer</button>}
  </form>;
}
