import {parseAssignment,validAssignmentId} from "./assignments.mjs";

// COUNT(*) is an int8. Keep it as decimal text all the way through JSON.
export function validAssignmentRevision(value) {
  return typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) &&
    (value.length < 19 || value <= "9223372036854775807");
}

export function parseReschedule(input,now=Date.now()) {
  if(!input || !validAssignmentId(input.assignmentId))return null;
  const schedule=parseAssignment(input,now);
  if(!schedule)return null;
  const result={...schedule,assignmentId:input.assignmentId};
  // Existing clients may omit the field. Never downgrade a malformed version.
  if(!Object.hasOwn(input,"expectedRevision"))return result;
  if(!validAssignmentRevision(input.expectedRevision))return null;
  return {...result,expectedRevision:input.expectedRevision};
}
