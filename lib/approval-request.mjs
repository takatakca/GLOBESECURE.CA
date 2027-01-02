import { parseApproval } from "./approval.mjs";
import { jsonContentType } from "./private-json.mjs";
import { BodyInputError, readJsonBody } from "./read-json.mjs";

const required = ["shiftId", "action", "expectedVersion"];

function parseCommand(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !required.every(key => Object.hasOwn(data, key))) return null;
  const size = required.length + Number(Object.hasOwn(data, "note"));
  if (Object.keys(data).length !== size) return null;

  // After JSON syntax validation, each colon outside strings introduces a
  // member. A flat command cannot contain more members than its own keys.
  // This also catches duplicate names spelled with different JSON escapes.
  const structure = text.replace(/"(?:[^"\\]|\\.)*"/g, "");
  if (structure.split(":").length !== size + 1) return null;
  if (Object.hasOwn(data, "note") && (typeof data.note !== "string" ||
      data.note.includes("\0") || !data.note.isWellFormed())) return null;
  return parseApproval(data);
}

export async function readApprovalRequest(request) {
  if (!jsonContentType(request.headers.get("content-type"))) {
    throw new BodyInputError("Le contenu doit être JSON en UTF-8.", 415);
  }
  return readJsonBody(request, undefined, text => {
    const approval = parseCommand(text);
    if (!approval) throw new BodyInputError("Décision de pointage invalide. Actualisez le relevé.");
    return approval;
  });
}
