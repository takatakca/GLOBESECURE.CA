import { patrolFrame } from "./patrol-entry.mjs";

export function startPatrolCamera({ video, onCode, onError }, browser = globalThis) {
  let closed = false;
  let stream;
  let frame = null;

  function stopTracks(source) {
    for (const track of source.getTracks()) {
      track.removeEventListener?.("ended", fail);
      try { track.stop(); } catch { /* Still release the other tracks. */ }
    }
  }

  function dispose() {
    if (closed) return;
    closed = true;
    if (frame !== null) browser.cancelAnimationFrame(frame);
    if (!stream) return;
    stopTracks(stream);
    if (video.srcObject === stream) video.srcObject = null;
  }

  function fail() {
    if (closed) return;
    dispose();
    onError("Lecteur QR indisponible. Saisissez le code manuellement.");
  }

  async function open() {
    if (!video || typeof browser.BarcodeDetector !== "function") return fail();
    const detector = new browser.BarcodeDetector({ formats: ["qr_code"] });
    const source = await browser.navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } }, audio: false
    });
    if (closed) return stopTracks(source);
    stream = source;
    for (const track of stream.getTracks()) track.addEventListener?.("ended", fail);
    video.srcObject = stream;
    await video.play();

    async function scan() {
      frame = null;
      if (closed || video.srcObject !== stream) return dispose();
      try {
        if (video.readyState >= 2) {
          const results = await detector.detect(video);
          if (closed || video.srcObject !== stream) return dispose();
          const reading = patrolFrame(results);
          if (reading.kind !== "empty") {
            dispose();
            if (reading.kind === "ambiguous") {
              onError("Plusieurs codes de contrôle détectés. Relancez la caméra en cadrant un seul code ou saisissez-le manuellement.");
            } else onCode(reading.code);
            return;
          }
        }
        frame = browser.requestAnimationFrame(scan);
      } catch {
        fail();
      }
    }
    if (!closed) frame = browser.requestAnimationFrame(scan);
  }

  open().catch(fail);
  return dispose;
}
