import { jsonContentType } from "./private-json.mjs";
import { BodyInputError, readJsonBody } from "./read-json.mjs";

function parseCommand(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;

  // JSON.parse keeps only the last value for a repeated name. Count the
  // original top-level members after syntax validation. Skip quoted text
  // and nested metadata, neither of which can supply a command field.
  let depth = 0;
  let fields = 0;
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}:]|\[|\]/g)) {
    if (token === "{" || token === "[") depth++;
    else if (token === "}" || token === "]") depth--;
    else if (token === ":" && depth === 1) fields++;
  }
  if (fields !== Object.keys(data).length) {
    throw new BodyInputError("Un champ de la demande apparaît plusieurs fois.");
  }
  return data;
}

export async function readServiceCommand(request) {
  if (!jsonContentType(request.headers.get("content-type"))) {
    throw new BodyInputError("Le contenu doit être JSON en UTF-8.", 415);
  }
  return readJsonBody(request, undefined, parseCommand);
}
