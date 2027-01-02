"use client";
import { useEffect, useRef, useState } from "react";
import { patrolPayload, patrolShift, visitOutcome } from "../../lib/patrol-entry.mjs";
import { startPatrolCamera } from "../../lib/patrol-camera.mjs";

const uncertain = "Passage non confirmé. Consultez l’historique avant de réessayer.";
const recognized = "Code QR reconnu. Confirmez le passage pour le quart indiqué.";

function VisitHistory({ revision, refresh }) {
  const [visits, setVisits] = useState([]);
  const [state, setState] = useState("loading");
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let current = true;
    setState("loading");
    async function load() {
      const response = await fetch("/api/agent/patrol", { cache: "no-store", signal: controller.signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data?.visits)) throw new Error();
      if (current) {
        setVisits(data.visits);
        setState("ready");
      }
    }
    load().catch(() => {
      if (current) setState("unavailable");
    }).finally(() => clearTimeout(timer));
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [revision]);

  return <>
    <div className="supervision-head">
      <h3>Mes derniers passages</h3>
      <button type="button" className="button button-outline button-small"
        disabled={state === "loading"} onClick={refresh}>
        {state === "loading" ? "Actualisation…" : "Actualiser l’historique"}
      </button>
    </div>
    {state === "unavailable" && <p role="alert">Historique indisponible. La liste peut être incomplète.</p>}
    <div className="assignment-list">
      {visits.map(item => <article key={item.id}>
        <span className="section-kicker">ENREGISTRÉ</span>
        <h3>{item.label}</h3>
        <p>{item.site_name} · {new Date(item.visited_at).toLocaleString("fr-CA")}</p>
      </article>)}
      {state === "ready" && !visits.length && <p className="muted">Aucun passage enregistré pour votre compte.</p>}
    </div>
  </>;
}

export default function AgentPatrol() {
  const [revision, setRevision] = useState(0);
  const [shift, setShift] = useState(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(null);
  const [scanning, setScanning] = useState(false);
  const video = useRef(null);
  const stopCamera = useRef(null);
  const pending = useRef(null);
  const refresh = () => setRevision(value => value + 1);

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
      setMessage(previous => sending ? uncertain : previous === recognized ? "" : previous);
    }
    function visibility() {
      if (document.hidden) suspend();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", suspend);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", suspend);
      cancel();
    };
  }, []);

  async function request(kind, payload) {
    if (pending.current || scanning || document.hidden) return;
    const controller = new AbortController();
    pending.current = { controller, kind };
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy(kind);
    setMessage("");
    setCode("");
    if (kind === "read") setShift(null);
    try {
      const response = await fetch(kind === "read" ? "/api/agent/shifts" : "/api/agent/patrol", {
        cache: "no-store", credentials: "same-origin", signal: controller.signal,
        ...(kind === "visit" ? {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
        } : {})
      });
      const data = await response.json();
      if (pending.current?.controller !== controller) return;
      if (kind === "read") {
        if (!response.ok) throw new Error();
        const active = patrolShift(data);
        setShift(active);
        if (!active) setMessage("Aucun quart actif. Commencez votre quart, puis vérifiez-le ici.");
        return;
      }
      switch (visitOutcome(response.status, data)) {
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
      clearTimeout(timer);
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
    request("visit", payload);
  }

  return <section className="assignment-panel" aria-label="Passage de ronde">
    <span className="section-kicker">RONDES / PASSAGES</span><h2>Enregistrer un contrôle</h2>
    <p className="muted">Vérifiez votre quart avant de saisir ou de scanner le code. Une affectation au site est requise.
      La lecture seule ne prouve pas la présence sur place. Ce formulaire ne conserve aucune photo et ne demande pas de position GPS.
      Changer d’onglet ou revérifier le quart efface le code saisi.</p>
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
      {scanning && <video ref={video} className="patrol-camera" muted playsInline aria-label="Visée caméra pour code QR" />}
    </>}
    {message && <p role="status" className="shift-message">{message}</p>}
    <VisitHistory revision={revision} refresh={refresh} />
  </section>;
}
