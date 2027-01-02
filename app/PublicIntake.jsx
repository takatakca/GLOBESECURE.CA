"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createSubmission } from "../lib/public-intake.mjs";
import { watchRetry } from "../lib/intake-retry.mjs";
import { focusBeforeDisable, markInvalid } from "../lib/intake-focus.mjs";
import { originalTextIssue } from "../lib/intake-text.mjs";
import { watchConsent } from "../lib/intake-consent.mjs";

export default function PublicIntake({ endpoint, title, instructions, button, confirmation, service, children }) {
  const heading = useId();
  const feedback = useId();
  const mounted = useRef(false);
  const fieldsRef = useRef(null);
  const feedbackRef = useRef(null);
  const reviewing = useRef(false);
  const consent = useRef(null);
  const [submit] = useState(() => createSubmission(endpoint));
  const [state, setState] = useState("loading");
  const [failure, setFailure] = useState(null);
  const [retryReady, setRetryReady] = useState(false);
  const [retryHint, setRetryHint] = useState(null);
  const pause = failure?.remaining ? failure : null;
  const sent = state === "sent";
  useEffect(() => {
    if (sent) return;
    // A new suggested service replaces the menu without remounting the form.
    const guard = watchConsent(fieldsRef.current, endpoint === "/api/contact" ? "service" : "interest");
    consent.current = guard;
    return () => {
      guard?.stop();
      consent.current = null;
    };
  }, [endpoint, service, sent]);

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
    if (!pause) return;
    return watchRetry(pause, setRetryHint, () => {
      setRetryHint(null);
      setFailure(null);
      setRetryReady(true);
    });
  }, [pause]);

  useEffect(() => {
    if (state === "ready" && reviewing.current) {
      reviewing.current = false;
      fieldsRef.current?.querySelector('input[name="name"]')?.focus();
    }
  }, [state]);

  useEffect(() => {
    if (state !== "ready" || !failure?.field) return;
    return markInvalid(fieldsRef.current, failure.field, feedback);
  }, [state, failure, feedback]);

  function review() {
    if (!submit.allowRetry()) return;
    consent.current?.expire();
    reviewing.current = true;
    setState("ready");
    setFailure(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (state !== "ready" || pause) return;
    setRetryReady(false);
    if (!consent.current?.valid()) {
      setFailure({ field: "consent", message: "Vérifiez votre choix et confirmez votre consentement avant l’envoi." });
      return;
    }
    if (!form.reportValidity()) return;
    const issue = originalTextIssue(form.elements);
    if (issue) {
      setFailure({ field: issue.field ?? null, message: issue.error });
      return;
    }
    // Capture before disabling the fieldset. Disabled fields are excluded
    // from native form data.
    const fields = new FormData(form);
    setFailure(null);
    const result = await submit(fields, () => {
      focusBeforeDisable(fieldsRef.current, feedbackRef.current);
      setState("sending");
    });
    if (!result || !mounted.current) return;
    if (result.ok) setState("sent");
    else {
      setFailure(result);
      setState(result.uncertain ? "uncertain" : "ready");
    }
  }

  return <form className={endpoint === "/api/careers" ? "quote-form career-form" : "quote-form"}
    method="post" action={endpoint} aria-labelledby={heading} onSubmit={handleSubmit}>
    <h3 id={heading}>{title}</h3>
    {state !== "sent" && <p>{instructions}</p>}
    <div ref={feedbackRef} role="group" aria-labelledby={heading} tabIndex={-1} className="intake-feedback">
      <p role="status" aria-atomic="true" className={state === "sent" ? "form-success" : undefined}>
        {state === "loading" && "Le formulaire nécessite JavaScript. Si les champs restent grisés, vérifiez son chargement avant de saisir vos renseignements."}
        {state === "sending" && "Transmission en cours…"}
        {state === "ready" && retryReady && "Vous pouvez maintenant réessayer. Vérifiez vos renseignements avant d’envoyer."}
        {state === "sent" && confirmation}
      </p>
      <p id={feedback} role="alert" className="form-error">{retryHint ?? failure?.message}</p>
    </div>
    {state === "uncertain" && <>
      <p>Pour un nouvel envoi, vous devrez redonner votre consentement.</p>
      <button type="button" className="button button-outline form-submit"
        aria-describedby={feedback} onClick={review}>Revoir ma demande sans l’envoyer</button>
    </>}
    {state !== "sent" && <fieldset ref={fieldsRef} disabled={state !== "ready"} aria-labelledby={heading}
      onInput={event => {
        if (failure?.field && event.target.name === failure.field) setFailure(null);
      }}>
      {children}
      <button className="button button-primary form-submit" type="submit"
        disabled={Boolean(pause)} aria-describedby={pause ? feedback : undefined}>{button}</button>
    </fieldset>}
  </form>;
}
