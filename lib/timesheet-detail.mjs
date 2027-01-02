import { reviewDecision } from "./timesheet-review.mjs";

export const reviewLabels = Object.freeze({
  approved: "Approuvé", revoked: "Approbation retirée", unreviewed: "Non vérifié",
});

// The session subject is opaque. Controls can change the visual order in
// a native confirm dialog, and HTML collapses runs of ordinary spaces.
// Escape the backslash too, so a literal escape cannot imitate a character.
export function reviewAgentLabel(subject) {
  return subject.replace(/[\\\p{White_Space}\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\p{M}]/gu,
    value => "\\u{" + value.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") + "}");
}

// The reader already requires canonical ISO instants. Keep every digit
// and the original UTC date, including when the shift crosses midnight.
const timestamp = value => value.slice(0, 10) + " " + value.slice(11, -1);

export function reviewDetails(row) {
  const decision = reviewDecision(row);
  if (!decision) return null;
  const approve = decision.action === "approve";
  const action = approve ? "Approuver" : "Retirer";
  const agent = reviewAgentLabel(row.agent_sub);
  const start = timestamp(row.started_at);
  const stop = timestamp(row.stopped_at);
  const hours = row.hours.toFixed(2) + " h";
  const status = reviewLabels[row.review_status];
  const reference = "Quart " + decision.shiftId;
  const version = "Version " + decision.expectedVersion;
  const prompt = [
    approve ? "Approuver ces heures ?" : "Retirer cette approbation ?",
    reference, status + " · " + version, "Agent " + agent,
    "Début UTC " + start, "Fin UTC " + stop, "Durée " + hours,
  ].join("\n");
  return {
    decision, agent, start, stop, hours, status, reference, version, action, prompt,
    actionLabel: [action, agent, start + " UTC", reference].join(" · "),
  };
}
