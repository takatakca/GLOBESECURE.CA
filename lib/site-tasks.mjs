import { validAssignmentId } from "./assignments.mjs";

function exactFields(input, fields) {
  return Object.keys(input).length === fields.length && fields.every(key => Object.hasOwn(input, key));
}

function text(value, min, max, multiline = false) {
  if (typeof value !== "string") return null;
  const normalized = multiline ? value.replaceAll("\r\n", "\n") : value;
  if (!multiline && /[\u2028\u2029]/u.test(normalized)) return null;
  if (/[\p{Cc}\p{Cs}]/u.test(multiline ? normalized.replaceAll("\n", "") : normalized)) return null;
  const trimmed = normalized.trim();
  const length = [...trimmed].length;
  return length >= min && length <= max ? trimmed : null;
}

// Agent receipts echo the stored instructions, even though the agent never
// submits them. Accept only text the supervisor could have saved as-is.
export function storedTaskInstructions(title, instructions) {
  return typeof title === "string" && title.length <= 280 &&
    typeof instructions === "string" && instructions.length <= 4000 &&
    text(title, 3, 140) === title && text(instructions, 5, 2000, true) === instructions;
}

function utcDeadline(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/.test(value)) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || value.startsWith("0000-")) return null;
  // Date.parse silently rolls invalid dates and 24:00 into the next day.
  const iso = new Date(time).toISOString();
  return iso.slice(0, 16) === value.slice(0, 16) ? iso : null;
}

// The caller supplies the authenticated role. Assignment scope and timing are
// checked in the database transaction, never inferred from the submitted task.
export function parseSiteTask(input, role) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { action, taskId, version } = input;
  const current = validAssignmentId(taskId) && Number.isSafeInteger(version) && version > 0;

  if (role === "globesecure_supervisor") {
    const fields = ["action", "title", "instructions", "dueAt"];
    if (action === "create") {
      if (!exactFields(input, [...fields, "assignmentId", "assignmentVersion"]) || !validAssignmentId(input.assignmentId)) return null;
      if (typeof input.assignmentVersion !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(input.assignmentVersion)) return null;
    } else if (action === "revise") {
      if (!exactFields(input, [...fields, "taskId", "version", "expectedStatus"]) || !current ||
          !["pending", "acknowledged"].includes(input.expectedStatus)) return null;
    } else return null;

    const title = text(input.title, 3, 140);
    const instructions = text(input.instructions, 5, 2000, true);
    const dueAt = utcDeadline(input.dueAt);
    if (!title || !instructions || !dueAt) return null;
    return action === "create"
      ? { action, assignmentId: input.assignmentId, assignmentVersion: input.assignmentVersion, title, instructions, dueAt }
      : { action, taskId, version, expectedStatus: input.expectedStatus, title, instructions, dueAt };
  }

  const { shiftId } = input;
  if (role !== "globesecure_agent" || !current || !validAssignmentId(shiftId)) return null;
  const fields = ["action", "taskId", "version", "shiftId"];
  if (action === "acknowledge" && exactFields(input, fields)) return { action, taskId, version, shiftId };
  if (action !== "complete") return null;
  const hasProof = Object.hasOwn(input, "proof");
  if (!exactFields(input, hasProof ? [...fields, "proof"] : fields)) return null;
  const proof = hasProof ? text(input.proof, 0, 500, true) : "";
  return proof === null ? null : { action, taskId, version, shiftId, proof };
}
