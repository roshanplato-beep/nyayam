"use client";

import { useState } from "react";
import { KeyboardIcon, LoaderCircleIcon, MicIcon, SendIcon, SquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AnswerCard, type AnswerData } from "./AnswerCard";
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
    <div className="space-y-4">
      <div className="flex justify-center">
        <ModeToggle mode={mode} onChange={setMode} />
      </div>

      <div className="grid justify-items-center gap-3 pt-6 pb-2">
        <button
          type="button"
          onClick={onMic}
          disabled={thinking}
          aria-pressed={rec.recording}
          aria-label={rec.recording ? "Stop recording and send" : "Start recording your question"}
          className={cn(
            "grid size-42 touch-manipulation place-items-center rounded-full outline-none transition-[transform,background-color] duration-200",
            "focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-[0.97] disabled:cursor-progress disabled:opacity-70",
            rec.recording
              ? "animate-mic-pulse bg-destructive text-white dark:text-[#1c0606]"
              : "bg-cta text-cta-foreground shadow-[0_10px_30px_color-mix(in_srgb,var(--cta)_35%,transparent)]",
          )}
        >
          {thinking ? <LoaderCircleIcon className="size-16 animate-spin" /> : rec.recording ? <SquareIcon className="size-16" /> : <MicIcon className="size-16" />}
        </button>
        <p className="min-h-6 text-center font-semibold" aria-live="polite">{status}</p>
        {error && <p role="alert" className="text-center text-sm font-semibold text-destructive">{error}</p>}
        {!typing && (
          <Button variant="ghost" size="sm" onClick={() => setTyping(true)}><KeyboardIcon /> Type instead</Button>
        )}
      </div>

      {typing && (
        <form onSubmit={onType} className="flex gap-2">
          <label htmlFor="q" className="sr-only">Type your question</label>
          <Input id="q" value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
            placeholder="e.g. New section for anticipatory bail?" autoComplete="off" enterKeyHint="send" />
          <Button type="submit" size="icon" aria-label="Ask" disabled={thinking || text.trim().length < 2}><SendIcon /></Button>
        </form>
      )}

      {answer && <AnswerCard data={answer} speak autoPlay={answer.voice} />}
    </div>
  );
}
