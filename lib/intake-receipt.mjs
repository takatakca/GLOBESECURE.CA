// Both public routes issue the same tiny receipt. Keep room for formatting
// without buffering an arbitrary response before the submission deadline.
const limit = 1024;
const jsonType = /^application\/json(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:utf-8|"utf-8"))?$/i;
// Parsing an object first would silently collapse repeated "ok" keys.
const accepted = /^[ \t\r\n]*\{[ \t\r\n]*"ok"[ \t\r\n]*:[ \t\r\n]*true[ \t\r\n]*\}[ \t\r\n]*$/;

async function discard(source) {
  // Neither a late cancellation nor a cleanup error can change the decision.
  try { await source.cancel(); } catch { /* best effort */ }
}

// A partial refusal is no more conclusive than a partial success. In
// particular, never let a ranged 429 replace the manual review step.
export function incompleteReply(response) {
  if (!response.redirected && response.status !== 206 && !response.headers.has("content-range")) return false;
  if (response.body) void discard(response.body);
  return true;
}

export async function confirmedReceipt(response, signal) {
  if (incompleteReply(response) || response.status !== 201) return false;
  const { body, headers } = response;
  if (!body) return false;
  const length = headers.get("content-length");
  if (signal.aborted || !jsonType.test(headers.get("content-type")?.trim() ?? "") ||
      (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))) {
    void discard(body);
    return false;
  }

  // A browser decodes compressed responses before exposing body chunks.
  // Only an identity representation has a comparable wire length.
  const encoding = headers.get("content-encoding")?.trim().toLowerCase();
  const compareLength = length !== null && (!encoding || encoding === "identity");
  const reader = body.getReader();
  const cancel = () => { void discard(reader); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    let bytes = 0;
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (signal.aborted) return false;
      if (done) return (!compareLength || bytes === Number(length)) && accepted.test(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > limit) {
        cancel();
        return false;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    if (!signal.aborted) cancel();
    return false;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
