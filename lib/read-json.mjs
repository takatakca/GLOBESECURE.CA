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

async function parseObject(reader, maxBytes, active) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (active && !active()) throw interrupted();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) throw new BodyInputError("Demande trop volumineuse.", 413);
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Not an object");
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
  let reader;
  try {
    reader = jsonReader(request, DEFAULT_JSON_BYTES);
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
    const data = await Promise.race([parseObject(reader, DEFAULT_JSON_BYTES, active), deadline]);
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
