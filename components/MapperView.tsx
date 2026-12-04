"use client";

import { useState } from "react";
import { ArrowRightIcon, LoaderCircleIcon, MicIcon, SquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Mapping } from "@/lib/legal";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { ModeToggle, useMode } from "./ModeToggle";
import { PageHeading } from "./PageHeading";
import { useTracker } from "./Tracker";
import { useStableSpeech } from "@/lib/speechApi";

type Result = AnswerData & { results: Mapping[] };

export function MapperView() {
  const [mode, setMode] = useMode();
  const { sessionId } = useTracker();
  const { api, status } = useStableSpeech();
  const listening = status.state === "listening" || status.state === "thinking";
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

  // Speech goes through the listening chain (Wispr → Sarvam → Gemini → browser).
  async function onMic() {
    if (listening) { api.cancel(); return; }
    setError(null);
    const r = await api.listen("auto");
    if (r.ok && r.text.trim()) {
      setQuery(r.text.trim());
      await lookup(r.text.trim(), "voice");
    } else if (r.reason === "blocked" || r.reason === "unsupported") {
      setError("Microphone is off. Allow it in your browser settings, or type the section.");
    } else if (r.reason !== "aborted") {
      setError("I couldn't hear that. Tap the mic and say it again.");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeading title="Section mapper">
        Say or type an old section, e.g. “CrPC 438”, “IPC 420”, “Evidence 65B”. New-code numbers work too (“BNSS 482”).
      </PageHeading>
      <ModeToggle mode={mode} onChange={setMode} />
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); lookup(query, "text"); }}>
        <label htmlFor="sec" className="sr-only">Section</label>
        <Input id="sec" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={120} placeholder="CrPC 438" autoComplete="off" enterKeyHint="search" />
        <Button type="button" variant={listening ? "destructive" : "outline"} size="icon" onClick={onMic}
          aria-pressed={listening} aria-label={listening ? "Stop listening" : "Say the section"}>
          {listening ? <SquareIcon /> : <MicIcon />}
        </Button>
        <Button type="submit" disabled={busy || !query.trim()}>{busy ? <LoaderCircleIcon className="animate-spin" /> : "Map"}</Button>
      </form>
      {listening && <p className="text-sm" aria-live="polite">{status.state === "thinking" ? "Working out what you said…" : "Listening… I stop by myself when you pause."}</p>}
      {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}

      {result && (
        <AnswerCard data={{ ...result, answer: result.not_sure ? result.answer : `${result.results.length} match${result.results.length > 1 ? "es" : ""} found.` }}>
          <div className="space-y-5">
            {result.results.map((m) => (
              <div key={m.id} className="space-y-2">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" role="group"
                  aria-label={`${m.old_act} section ${m.old_section} maps to ${m.new_act} section ${m.new_section}`}>
                  <div className="rounded-lg bg-muted p-3 text-center">
                    <div className="text-xs font-bold text-muted-foreground">{m.old_act}</div>
                    <div className="font-heading text-2xl font-semibold">{m.old_section}</div>
                  </div>
                  <ArrowRightIcon className="size-6 text-muted-foreground" aria-hidden />
                  <div className="rounded-lg bg-accent p-3 text-center text-accent-foreground">
                    <div className="text-xs font-bold opacity-80">{m.new_act}</div>
                    <div className="font-heading text-2xl font-semibold">{m.new_section}</div>
                  </div>
                </div>
                <p className="font-semibold">{m.subject}</p>
                {mode === "explain" && <p className="text-sm text-muted-foreground">{m.note}</p>}
              </div>
            ))}
          </div>
        </AnswerCard>
      )}
    </div>
  );
}
