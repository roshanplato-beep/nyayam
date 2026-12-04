"use client";

import { useState } from "react";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { KeyboardIcon, LoaderIcon, MicIcon, SendIcon, StopIcon } from "./icons";
import { ModeToggle, useMode } from "./ModeToggle";
import { useTracker } from "./Tracker";
import { useRecorder } from "./useRecorder";

// Main screen: one big mic, the Quick/Explain toggle, and the answer card. Nothing else.
export function VoiceHome() {
  const [mode, setMode] = useMode();
  const rec = useRecorder();
  const { sessionId } = useTracker();
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<(AnswerData & { voice: boolean }) | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");

  async function handle(res: Response, voice: boolean, question?: string) {
    const data = await res.json().catch(() => ({ error: "Network problem. Please try again." }));
    if (!res.ok) { setError(data.error ?? "Something went wrong. Please try again."); return; }
    setAnswer({ ...data, question, voice });
  }

  async function sendVoice(blob: Blob | null) {
    if (!blob) return;
    setThinking(true);
    setError(null);
    try {
      const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      const form = new FormData();
      form.append("audio", new File([blob], `question.${ext}`, { type: blob.type.split(";")[0] }));
      form.append("mode", mode);
      form.append("purpose", "ask");
      if (sessionId) form.append("session_id", sessionId);
      await handle(await fetch("/api/voice", { method: "POST", body: form }), true);
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      setThinking(false);
    }
  }

  async function onMic() {
    if (thinking) return;
    if (rec.recording) {
      await sendVoice(await rec.stop());
      return;
    }
    setError(null);
    navigator.vibrate?.(10);
    const problem = await rec.start((clip) => sendVoice(clip));
    if (problem) { setError(problem); setTyping(true); }
  }

  async function onType(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (q.length < 2 || thinking) return;
    setThinking(true);
    setError(null);
    try {
      await handle(await fetch("/api/ask", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, mode, ...(sessionId ? { session_id: sessionId } : {}) }),
      }), false, q);
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      setThinking(false);
    }
  }

  const status = thinking
    ? "Finding the answer…"
    : rec.recording
      ? `Listening… 0:${String(rec.elapsed).padStart(2, "0")} — tap to stop`
      : "Tap and ask a procedure question";

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "center" }}>
        <ModeToggle mode={mode} onChange={setMode} />
      </div>

      <div className="mic-wrap">
        <button
          className="mic"
          onClick={onMic}
          disabled={thinking}
          aria-pressed={rec.recording}
          aria-label={rec.recording ? "Stop recording and send" : "Start recording your question"}
        >
          {thinking ? <LoaderIcon /> : rec.recording ? <StopIcon /> : <MicIcon />}
        </button>
        <p className="mic-status" aria-live="polite">{status}</p>
        {error && <p className="error" role="alert">{error}</p>}
        {!typing && (
          <button className="btn btn-ghost small" onClick={() => setTyping(true)}><KeyboardIcon size={20} /> Type instead</button>
        )}
      </div>

      {typing && (
        <form onSubmit={onType} className="row" style={{ flexWrap: "nowrap" }}>
          <label htmlFor="q" className="sr-only">Type your question</label>
          <input id="q" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
            placeholder="e.g. New section for anticipatory bail?" autoComplete="off" enterKeyHint="send" />
          <button className="btn btn-primary icon-btn" type="submit" aria-label="Ask" disabled={thinking || text.trim().length < 2}><SendIcon /></button>
        </form>
      )}

      {answer && <AnswerCard data={answer} speak autoPlay={answer.voice} />}
    </div>
  );
}
