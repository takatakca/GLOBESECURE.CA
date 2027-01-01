"use client";
import { useEffect, useId, useState } from "react";
import { createSubmission } from "../lib/public-intake.mjs";

export default function PublicIntake({ endpoint, title, instructions, button, confirmation, children }) {
  const heading = useId();
  const [submit] = useState(() => createSubmission(endpoint));
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  useEffect(() => { setState("ready"); }, []);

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
    if (!result) return;
    if (result.ok) setState("sent");
    else {
      setError(result.message);
      setState("ready");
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
    {state !== "sent" && <fieldset disabled={state !== "ready"} aria-labelledby={heading}>
      {children}
      <button className="button button-primary form-submit" type="submit">{button}</button>
    </fieldset>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </form>;
}
