"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpenIcon, LoaderCircleIcon, PlayIcon, RotateCcwIcon, SquareIcon, ThumbsDownIcon, ThumbsUpIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useTracker } from "./Tracker";

export type Citation = { id: string; title: string; source_ref: string };
export type AnswerData = {
  answer_id: string | null;
  answer: string;
  citations: Citation[];
  not_sure: boolean;
  language?: string;
  transcript?: string;
  question?: string;
};

type AudioState = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export function AnswerCard({ data, speak = false, autoPlay = false, children }: {
  data: AnswerData;
  speak?: boolean;      // offer TTS playback
  autoPlay?: boolean;   // start speaking as soon as the audio arrives
  children?: React.ReactNode;
}) {
  const { track } = useTracker();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const listened = useRef(0);
  const lastT = useRef(0);
  const reported = useRef(true);
  const [audioState, setAudioState] = useState<AudioState>("idle");
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const answerId = data.answer_id;

  const report = useCallback((completed: boolean) => {
    const a = audioRef.current;
    if (reported.current || !answerId || !a) return;
    reported.current = true;
    track({
      name: "answer_listen", answer_id: answerId, value: Math.round(listened.current * 10) / 10,
      props: { completed, duration: Number.isFinite(a.duration) ? Math.round(a.duration) : 0 },
    });
  }, [answerId, track]);

  const startPlayback = useCallback(async () => {
    const a = audioRef.current;
    if (!a) return;
    listened.current = 0; lastT.current = a.currentTime; reported.current = false;
    try { await a.play(); } catch { setAudioState("paused"); }
  }, []);

  const load = useCallback(async () => {
    if (!answerId) return;
    setAudioState("loading");
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer_id: answerId }) });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(blob);
      audioRef.current!.src = urlRef.current;
      await startPlayback();
    } catch {
      setAudioState("error");
    }
  }, [answerId, startPlayback]);

  // On a phone the answer appears below the big mic; bring it into view so it isn't missed.
  useEffect(() => {
    const el = cardRef.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.55) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [answerId]);

  // New answer: reset, optionally auto-play. On change/unmount, count an unfinished playback as a skip.
  useEffect(() => {
    setRating(null);
    setAudioState("idle");
    if (speak && autoPlay) load();
    return () => {
      const a = audioRef.current;
      if (a && !a.paused && !reported.current && answerId) {
        track({ name: "answer_skip", answer_id: answerId, props: { reason: "new_question" } });
        report(false);
      }
      a?.pause();
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerId]);

  function onTimeUpdate() {
    const a = audioRef.current!;
    const t = a.currentTime;
    if (t > lastT.current && t - lastT.current < 2) listened.current += t - lastT.current;
    lastT.current = t;
  }

  function stop() {
    const a = audioRef.current;
    if (!a || !answerId) return;
    a.pause();
    track({ name: "answer_skip", answer_id: answerId, value: Math.round(a.currentTime), props: { reason: "stop" } });
    report(false);
    a.currentTime = 0;
    setAudioState("paused");
  }

  function replay() {
    const a = audioRef.current;
    if (!a || !answerId) return;
    if (!a.src) { load(); return; }
    if (!a.paused) report(false);
    track({ name: "answer_replay", answer_id: answerId });
    a.currentTime = 0;
    startPlayback();
  }

  async function rate(value: 1 | -1) {
    if (!answerId) return;
    setRating(value);
    await fetch("/api/rate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer_id: answerId, rating: value }) }).catch(() => {});
  }

  const heard = data.transcript ?? data.question;

  return (
    <Card ref={cardRef} aria-live="polite" aria-label="Answer" className="scroll-mt-20 gap-4">
      <CardContent className="space-y-3">
        {heard && <p className="text-muted-foreground italic">“{heard}”</p>}
        {data.not_sure && (
          <Badge className="gap-1 bg-warning text-warning-foreground"><TriangleAlertIcon className="size-3.5" /> Not in our dataset</Badge>
        )}
        <p className="text-[1.05rem] leading-relaxed whitespace-pre-line" lang={data.language?.slice(0, 2)}>{data.answer}</p>
        {children}

        {data.citations.length > 0 && (
          <div className="space-y-2 pt-1">
            <h3 className="font-sans text-sm font-semibold text-muted-foreground">Sources</h3>
            <ul className="grid gap-2">
              {data.citations.map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-sm">
                  <BookOpenIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <span>
                    <strong>{c.source_ref}</strong>
                    {c.title && c.title !== c.source_ref && <span className="text-muted-foreground"> — {c.title}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>

      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => setAudioState("playing")}
        onPause={() => setAudioState((s) => (s === "playing" ? "paused" : s))}
        onEnded={() => { setAudioState("ended"); report(true); }}
        onTimeUpdate={onTimeUpdate}
        hidden
      />

      {answerId && (
        <CardFooter className="flex-wrap gap-2 border-t pt-4">
          {speak && (
            audioState === "playing" ? (
              <Button variant="outline" onClick={stop}><SquareIcon /> Stop</Button>
            ) : audioState === "loading" ? (
              <Button variant="outline" disabled><LoaderCircleIcon className="animate-spin" /> Loading voice…</Button>
            ) : audioState === "idle" || audioState === "error" ? (
              <Button variant="outline" onClick={load}><PlayIcon /> {audioState === "error" ? "Voice unavailable — retry" : "Listen"}</Button>
            ) : (
              <Button variant="outline" onClick={replay}><RotateCcwIcon /> Replay</Button>
            )
          )}
          <div className="ml-auto flex gap-2" role="group" aria-label="Was this helpful?">
            <Button variant="outline" size="icon" aria-label="Helpful" aria-pressed={rating === 1} onClick={() => rate(1)}
              className={cn(rating === 1 && "border-success text-success")}><ThumbsUpIcon /></Button>
            <Button variant="outline" size="icon" aria-label="Not helpful" aria-pressed={rating === -1} onClick={() => rate(-1)}
              className={cn(rating === -1 && "border-destructive text-destructive")}><ThumbsDownIcon /></Button>
          </div>
          {rating !== null && <p role="status" className="w-full text-sm text-muted-foreground">Thanks — noted.</p>}
        </CardFooter>
      )}
    </Card>
  );
}
