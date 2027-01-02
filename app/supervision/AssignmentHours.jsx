"use client";
import { useState } from "react";
import { MAX_SHIFT_HOURS } from "../../lib/assignments.mjs";
import { assignmentMinute, assignmentTimePreview } from "../../lib/assignment-time.mjs";
import { formatPlannedDuration } from "../../lib/agenda-duration.mjs";
import MontrealMinuteField from "./MontrealMinuteField";

const messages = {
  incomplete: "Indiquez le début et la fin pour voir la durée du mandat.",
  invalid: "Vérifiez les dates et les heures du mandat.",
  gap: "Choisissez une heure qui existe à Montréal.",
  occurrence: "Choisissez la première ou la deuxième occurrence de chaque heure répétée.",
  order: "La fin doit suivre le début du mandat.",
  long: "Ce mandat dépasse la durée maximale. Raccourcissez le quart.",
};

// The keyed form mounts a new pair of fields whenever the editor changes.
function useBoundary(saved) {
  const [initial] = useState(() => assignmentMinute(saved));
  const [value, setValue] = useState({ minute: initial.initialMinute, occurrence: initial.initialOccurrence });
  function onChange(minute, occurrence) {
    // Never carry an occurrence into a different minute. Returning to a
    // saved minute restores its original choice, including the second hour.
    const original = minute === initial.initialMinute ? initial.initialOccurrence : "";
    setValue({ minute, occurrence: occurrence ?? original });
  }
  return { ...value, onChange };
}

export default function AssignmentHours({ editing, disabled }) {
  const start = useBoundary(editing?.starts_at);
  const end = useBoundary(editing?.ends_at);
  const preview = assignmentTimePreview({
    startsAt: start.minute, startsAtOccurrence: start.occurrence,
    endsAt: end.minute, endsAtOccurrence: end.occurrence,
  }, editing);
  return <>
    <MontrealMinuteField name="startsAt" label="Début" disabled={disabled} {...start}/>
    <MontrealMinuteField name="endsAt" label="Fin" disabled={disabled} {...end}/>
    <div>
      <p role="status" aria-atomic="true" className={["ready", "incomplete"].includes(preview.kind) ? "muted" : "form-error"}>
        {preview.kind === "ready"
          ? <strong>Durée prévue · {formatPlannedDuration(preview.elapsedMs)}</strong>
          : messages[preview.kind]}
      </p>
      <p className="muted">Maximum de {MAX_SHIFT_HOURS} heures réelles, même lors du changement d’heure.</p>
    </div>
  </>;
}
