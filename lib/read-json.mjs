import { jsonContentType } from "./private-json.mjs";

export class BodyInputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const DEFAULT_JSON_BYTES = 12000;
function jsonReader(request, maxBytes) {
  const type = request.headers.get("content-type") || "";
  if (!/^application\/json(?:\s*;|\s*$)/i.test(type)) {
    throw new BodyInputError("Le contenu doit être JSON.", 415);
  }
  const provided = request.headers.get("content-length");
  if (provided !== null && (!/^\d+$/.test(provided) || Number(provided) > maxBytes)) {
    throw new BodyInputError("Demande trop volumineuse.", 413);
  }
  if (!request.body) throw new BodyInputError("Corps de demande manquant.");
  return request.body.getReader();
}

// Only called on a syntactically valid JSON object. Each top-level member
// contributes one colon. JSON.parse has already decoded escapes and folded
// repeated names, so a lower key count means a field was supplied twice.
function topLevelFieldCount(text) {
  let depth = 0;
  let quoted = false;
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === "\\") i++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") depth--;
    else if (char === ":" && depth === 1) count++;
  }
  return count;
}

async function parseObject(reader, maxBytes, { active, uniqueFields = false, expectedBytes = null } = {}) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (active && !active()) throw interrupted();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) throw new BodyInputError("Demande trop volumineuse.", 413);
    if (expectedBytes !== null && total > expectedBytes) throw incomplete();
    text += decoder.decode(value, { stream: true });
  }
  if (expectedBytes !== null && total !== expectedBytes) throw incomplete();
  text += decoder.decode();
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Not an object");
  if (uniqueFields && topLevelFieldCount(text) !== Object.keys(data).length) {
    throw new BodyInputError("Un champ du formulaire est répété.");
  }
  return data;
}

export async function readJsonBody(request, maxBytes = DEFAULT_JSON_BYTES) {
  const reader = jsonReader(request, maxBytes);
  try {
    return await parseObject(reader, maxBytes);
  } catch (error) {
    if (error instanceof BodyInputError) {
      await reader.cancel().catch(() => {});
      throw error;
    }
    throw new BodyInputError("Format JSON invalide.");
  } finally {
    reader.releaseLock();
  }
}

const interrupted = () => new BodyInputError("Réception de la demande interrompue.", 408);
const incomplete = () => new BodyInputError("La taille de la demande ne correspond pas au contenu annoncé.");

async function discard(source) {
  try { await source?.cancel(); } catch { /* cleanup cannot replace the refusal */ }
}

// Only the public intake routes opt into this deadline. A client may
// disconnect after a partial body or leave the stream open indefinitely.
export async function readPublicJsonBody(request, clock = globalThis) {
  const { signal } = request;
  if (signal?.aborted) {
    void discard(request.body);
    throw interrupted();
  }
  let reader, expectedBytes;
  try {
    // These two forms submit whole JSON objects. Even a complete-looking
    // fragment cannot establish that all fields and consent were received.
    if (request.headers.has("content-range")) throw new BodyInputError("Demande partielle refusée.");
    // These routes read raw UTF-8 bytes. Do not guess a charset, treat
    // compressed bytes as JSON or pick one of several combined headers.
    if (!jsonContentType(request.headers.get("content-type"))) {
      throw new BodyInputError("Le formulaire doit être transmis en JSON UTF-8.", 415);
    }
    const encoding = request.headers.get("content-encoding");
    if (encoding !== null && encoding.trim().toLowerCase() !== "identity") {
      throw new BodyInputError("Le formulaire doit être transmis sans compression.", 415);
    }
    const length = request.headers.get("content-length");
    reader = jsonReader(request, DEFAULT_JSON_BYTES);
    // jsonReader already validates the decimal length and upper bound.
    // Count the actual input bytes, including split UTF-8 sequences.
    expectedBytes = length === null ? null : Number(length);
  } catch (error) {
    void discard(request.body);
    throw error;
  }
  let timer, stop;
  let stopped = false;
  const active = () => !stopped && !signal?.aborted;
  const deadline = new Promise((_, reject) => {
    stop = () => {
      stopped = true;
      reject(interrupted());
    };
    signal?.addEventListener("abort", stop, { once: true });
    timer = clock.setTimeout(stop, 15000);
  });
  try {
    const data = await Promise.race([
      parseObject(reader, DEFAULT_JSON_BYTES, { active, expectedBytes, uniqueFields: true }),
      deadline
    ]);
    if (!active()) throw interrupted();
    return data;
  } catch (error) {
    void discard(reader);
    if (!active()) throw interrupted();
    if (error instanceof BodyInputError) throw error;
    throw new BodyInputError("Format JSON invalide.");
  } finally {
    stopped = true;
    signal?.removeEventListener("abort", stop);
    clock.clearTimeout(timer);
    reader.releaseLock();
  }
}

export function bodyFailure(error) {
  return { message: error instanceof BodyInputError ? error.message : "Requête invalide.", status: error instanceof BodyInputError ? error.status : 400 };
}
