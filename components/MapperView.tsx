"use client";

import { useState } from "react";
import type { Mapping } from "@/lib/legal";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { ArrowRightIcon, LoaderIcon, MicIcon, StopIcon } from "./icons";
import { ModeToggle, useMode } from "./ModeToggle";
import { useTracker } from "./Tracker";
import { useRecorder } from "./useRecorder";

type Result = AnswerData & { results: Mapping[] };

export function MapperView() {
  const [mode, setMode] = useMode();
  const { sessionId } = useTracker();
  const rec = useRecorder();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function lookup(q: string, inputType: "voice" | "text") {
    if (q.trim().length < 1) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/lookup", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "map", query: q.trim(), input_type: inputType, mode, ...(sessionId ? { session_id: sessionId } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Lookup failed.");
      else setResult({ ...data, question: q.trim() });
    } catch { setError("Network problem. Please try again."); }
    finally { setBusy(false); }
  }

  async function transcribeAndLookup(blob: Blob | null) {
    if (!blob) return;
    setBusy(true); setError(null);
    try {
      const form = new FormData();
      form.append("audio", new File([blob], "q.webm", { type: blob.type.split(";")[0] }));
      form.append("mode", mode);
      form.append("purpose", "transcribe");
      const res = await fetch("/api/voice", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Couldn't hear that."); setBusy(false); return; }
      setQuery(data.transcript);
      await lookup(data.transcript, "voice");
    } catch { setError("Network problem. Please try again."); setBusy(false); }
  }

  async function onMic() {
    if (rec.recording) return transcribeAndLookup(await rec.stop());
    const problem = await rec.start(transcribeAndLookup);
    if (problem) setError(problem);
  }

  return (
    <div className="stack">
      <div><h1>Section mapper</h1><p className="muted">Say or type an old section, e.g. “CrPC 438”, “IPC 420”, “Evidence 65B”. New-code numbers work too (“BNSS 482”).</p></div>
      <ModeToggle mode={mode} onChange={setMode} />
      <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); lookup(query, "text"); }}>
        <label htmlFor="sec" className="sr-only">Section</label>
        <input id="sec" className="input" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={120} placeholder="CrPC 438" autoComplete="off" enterKeyHint="search" />
        <button type="button" className="btn icon-btn" onClick={onMic} aria-pressed={rec.recording} aria-label={rec.recording ? "Stop recording" : "Say the section"}>
          {rec.recording ? <StopIcon /> : <MicIcon />}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !query.trim()}>{busy ? <LoaderIcon /> : "Map"}</button>
      </form>
      {rec.recording && <p className="small" aria-live="polite">Listening… tap stop when done.</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {result && (
        <AnswerCard data={{ ...result, answer: result.not_sure ? result.answer : `${result.results.length} match${result.results.length > 1 ? "es" : ""} found.` }}>
          <div className="stack">
            {result.results.map((m) => (
              <div key={m.id}>
                <div className="map-grid" role="group" aria-label={`${m.old_act} section ${m.old_section} maps to ${m.new_act} section ${m.new_section}`}>
                  <div className="map-cell"><div className="act">{m.old_act}</div><div className="sec">{m.old_section}</div></div>
                  <ArrowRightIcon size={24} />
                  <div className="map-cell map-new"><div className="act">{m.new_act}</div><div className="sec">{m.new_section}</div></div>
                </div>
                <p style={{ marginTop: 8 }}><strong>{m.subject}</strong></p>
                {mode === "explain" && <p className="small">{m.note}</p>}
              </div>
            ))}
          </div>
        </AnswerCard>
      )}
    </div>
  );
}
