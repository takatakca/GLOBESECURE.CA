import { patrolFrame } from "./patrol-entry.mjs";

export const CAMERA_SECONDS = 60;

export function startPatrolCamera({ video, onCode, onError }, browser = globalThis) {
  let closed = false;
  let stream;
  let frame = null;
  const duration = CAMERA_SECONDS * 1000;
  const deadline = browser.performance.now() + duration;
  const timer = browser.setTimeout(expire, duration);

  function stopTracks(source) {
    for (const track of source.getTracks()) {
      track.removeEventListener?.("ended", fail);
      try { track.stop(); } catch { /* Still release the other tracks. */ }
    }
  }

  function dispose() {
    if (closed) return;
    closed = true;
    browser.clearTimeout(timer);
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

  function expire() {
    if (closed) return;
    dispose();
    onError("Délai de lecture écoulé. Relancez la caméra ou saisissez le code manuellement.");
  }

  // Browser timers can run after an already queued permission or detection
  // callback. Never attach a late stream or accept a code past the deadline.
  function active() {
    if (!closed && browser.performance.now() >= deadline) expire();
    return !closed;
  }

  async function open() {
    if (!video || typeof browser.BarcodeDetector !== "function") return fail();
    const detector = new browser.BarcodeDetector({ formats: ["qr_code"] });
    const source = await browser.navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } }, audio: false
    });
    if (closed) return stopTracks(source);
    stream = source;
    if (!active()) return;
    for (const track of stream.getTracks()) track.addEventListener?.("ended", fail);
    video.srcObject = stream;
    await video.play();

    async function scan() {
      frame = null;
      if (!active()) return;
      if (video.srcObject !== stream) return fail();
      try {
        if (video.readyState >= 2) {
          const results = await detector.detect(video);
          if (!active()) return;
          if (video.srcObject !== stream) return fail();
          const reading = patrolFrame(results);
          if (!active()) return;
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
    if (active()) frame = browser.requestAnimationFrame(scan);
  }

  open().catch(fail);
  return dispose;
}
