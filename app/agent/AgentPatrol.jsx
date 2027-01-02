"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import VisitHistory from "./VisitHistory";
import { patrolPayload, patrolShift, visitOutcome } from "../../lib/patrol-entry.mjs";
import { patrolExchange } from "../../lib/patrol-exchange.mjs";
import { CAMERA_SECONDS, startPatrolCamera } from "../../lib/patrol-camera.mjs";
import { onPatrolSuspend } from "../../lib/patrol-suspension.mjs";

const uncertain = "Passage non confirmé. Consultez l’historique avant de réessayer.";
const recognized = "Code QR reconnu. Confirmez le passage pour le quart indiqué.";

export default function AgentPatrol() {
  const [revision, setRevision] = useState(0);
  const [shift, setShift] = useState(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [historyWarning, setHistoryWarning] = useState("");
  const [busy, setBusy] = useState(null);
  const [scanning, setScanning] = useState(false);
  const video = useRef(null);
  const stopCamera = useRef(null);
  const pending = useRef(null);
  const refresh = () => setRevision(value => value + 1);
  const shiftChanged = useCallback(() => {
    if (pending.current?.kind === "read") return;
    // A concurrent write keeps its own receipt, even if this read discovers
    // a closed shift. Never repeat a scan or POST to recover history.
    stopCamera.current?.();
    setScanning(false);
    setCode("");
    setShift(null);
    setMessage(previous => previous === recognized ? "" : previous);
    setHistoryWarning("Le quart a changé. Vérifiez-le à nouveau pour consulter ses passages.");
  }, []);

  useEffect(() => {
    if (!scanning || !shift || document.hidden) return;
    stopCamera.current = startPatrolCamera({
      video: video.current,
      onCode(value) {
        setCode(value);
        setMessage(recognized);
        setScanning(false);
      },
      onError(error) {
        setCode("");
        setMessage(error);
        setScanning(false);
      }
    });
    return () => stopCamera.current?.();
  }, [scanning, shift]);

  useEffect(() => {
    function cancel() {
      stopCamera.current?.();
      pending.current?.controller.abort();
      pending.current = null;
    }
    function suspend() {
      const sending = pending.current?.kind === "visit";
      cancel();
      setCode("");
      setScanning(false);
      setShift(null);
      setBusy(null);
      setRevision(value => value + 1);
      setHistoryWarning("");
      setMessage(previous => sending || previous === uncertain ? uncertain : "");
    }
    const detach = onPatrolSuspend(suspend);
    return () => {
      detach();
      cancel();
    };
  }, []);

  async function request(kind, payload) {
    if (pending.current || scanning || document.hidden) return;
    const controller = new AbortController();
    pending.current = { controller, kind };
    setBusy(kind);
    setMessage("");
    setCode("");
    if (kind === "read") {
      setShift(null);
      setHistoryWarning("");
    }
    try {
      const response = await patrolExchange(kind, payload, { signal: controller.signal });
      if (pending.current?.controller !== controller) return;
      if (!response || document.hidden) throw new Error();
      const { status, data } = response;
      if (kind === "read") {
        const active = patrolShift(data);
        setShift(active);
        if (!active) setMessage("Aucun quart actif. Commencez votre quart, puis vérifiez-le ici.");
        return;
      }
      switch (visitOutcome(status, data, payload)) {
        case "recorded":
          setMessage("Passage enregistré pour le quart indiqué.");
          refresh();
          break;
        case "duplicate":
          setMessage("Ce passage est déjà enregistré pour ce quart.");
          refresh();
          break;
        case "verify":
          setShift(null);
          setMessage("Quart à vérifier. Relevez à nouveau le code après vérification.");
          break;
        case "denied":
          setShift(null);
          setMessage("Accès refusé. Vérifiez votre quart et votre affectation au site.");
          break;
        case "invalid":
          setMessage("Code ou quart invalide. Vérifiez le point de contrôle et votre quart.");
          break;
        default:
          throw new Error();
      }
    } catch {
      if (pending.current?.controller !== controller) return;
      setShift(null);
      setMessage(kind === "read" ? "Quart non confirmé. Réessayez la vérification." : uncertain);
      if (kind === "visit") refresh();
    } finally {
      if (pending.current?.controller === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  function submit(event) {
    event.preventDefault();
    const payload = patrolPayload(code, shift);
    if (!payload) return setMessage("Vérifiez le quart et les 32 caractères du code.");
    if (!globalThis.crypto?.randomUUID) {
      setMessage("Confirmation indisponible dans ce navigateur. Aucun passage envoyé.");
      return;
    }
    request("visit", { ...payload, attemptId: globalThis.crypto.randomUUID() });
  }

  return <section className="assignment-panel" aria-label="Passage de ronde">
    <span className="section-kicker">RONDES / PASSAGES</span><h2>Enregistrer un contrôle</h2>
    <p className="muted">Vérifiez votre quart avant de saisir ou de scanner le code. Une affectation au site est requise.
      La lecture seule ne prouve pas la présence sur place. Ce formulaire ne conserve aucune photo et ne demande pas de position GPS.
      Changer d’onglet ou quitter la page efface le code et masque les passages.
      Au retour, vérifiez à nouveau le quart avant de saisir un code.</p>
    <div className="shift-buttons">
      <button type="button" className="button button-outline button-small" disabled={!!busy || scanning}
        onClick={() => request("read")}>{busy === "read" ? "Vérification…" : "Vérifier mon quart"}</button>
    </div>
    {shift && <>
      <p>Quart commencé le {new Date(shift.started_at).toLocaleString("fr-CA")}</p>
      <form onSubmit={submit} action="/api/agent/patrol" method="post" className="assignment-form">
        <label>Code du point de contrôle *
          <input value={code} onChange={event => { setCode(event.target.value); setMessage(""); }}
            minLength={32} maxLength={250} autoComplete="off" spellCheck={false} required
            disabled={!!busy || scanning} placeholder="Code de contrôle ou QR" />
        </label>
        <button type="submit" className="button button-primary" disabled={!!busy || scanning}>
          {busy === "visit" ? "Enregistrement…" : "Confirmer mon passage ↗"}
        </button>
      </form>
      <div className="shift-buttons">
        <button type="button" className="button button-outline button-small" disabled={!!busy} onClick={() => {
          if (scanning) stopCamera.current?.();
          setCode("");
          setMessage("");
          setScanning(!scanning);
        }}>{scanning ? "Arrêter la caméra" : "Scanner un code QR"}</button>
      </div>
      {scanning && <>
        <p role="status" className="muted">Cadrez un seul code de contrôle. Si plusieurs codes différents sont reconnus, la lecture s’arrête sans en sélectionner.
          La lecture est limitée à {CAMERA_SECONDS} secondes, demande d’autorisation comprise. Vous pouvez l’arrêter et saisir le code manuellement.</p>
        <video ref={video} className="patrol-camera" muted playsInline aria-label="Visée caméra pour code QR" />
      </>}
    </>}
    {message && <p role="status" className="shift-message">{message}</p>}
    {historyWarning && <p role="alert" className="form-error">{historyWarning}</p>}
    {busy !== "read" && <VisitHistory key={(shift?.id ?? "recent") + "-" + revision}
      shiftId={shift?.id ?? null} onShiftChanged={shiftChanged} />}
  </section>;
}
