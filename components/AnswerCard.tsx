"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertIcon, BookIcon, LoaderIcon, PlayIcon, ReplayIcon, StopIcon, ThumbDownIcon, ThumbUpIcon } from "./icons";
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
    if (!answerId || data.not_sure && !data.answer) return;
    setAudioState("loading");
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer_id: answerId }) });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(blob);
      const a = audioRef.current!;
      a.src = urlRef.current;
      await startPlayback();
    } catch {
      setAudioState("error");
    }
  }, [answerId, data.not_sure, data.answer, startPlayback]);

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
    <section className="card" aria-labelledby="answer-heading" aria-live="polite">
      <h2 id="answer-heading" className="sr-only">Answer</h2>
      {heard && <p className="question-echo">“{heard}”</p>}
      {data.not_sure && (
        <p><span className="badge badge-warn"><AlertIcon size={14} /> Not in our dataset</span></p>
      )}
      <p className="answer-text" lang={data.language?.slice(0, 2)}>{data.answer}</p>
      {children}

      {data.citations.length > 0 && (
        <>
          <h3 className="small muted" style={{ margin: "12px 0 0" }}>Sources</h3>
          <ul className="citations">
            {data.citations.map((c) => (
              <li key={c.id}><BookIcon size={16} /><span><strong>{c.source_ref}</strong>{c.title && c.title !== c.source_ref ? <span className="muted"> — {c.title}</span> : null}</span></li>
            ))}
          </ul>
        </>
      )}

      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => setAudioState("playing")}
        onPause={() => setAudioState((s) => (s === "playing" ? "paused" : s))}
        onEnded={() => { setAudioState("ended"); report(true); }}
        onTimeUpdate={onTimeUpdate}
        hidden
      />

      <div className="actions">
        {speak && answerId && (
          audioState === "playing" ? (
            <button className="btn" onClick={stop}><StopIcon size={20} /> Stop</button>
          ) : audioState === "loading" ? (
            <button className="btn" disabled><LoaderIcon size={20} /> Loading voice…</button>
          ) : audioState === "idle" || audioState === "error" ? (
            <button className="btn" onClick={load}><PlayIcon size={20} /> {audioState === "error" ? "Voice unavailable — retry" : "Listen"}</button>
          ) : (
            <button className="btn" onClick={replay}><ReplayIcon size={20} /> Replay</button>
          )
        )}
        {answerId && (
          <span className="row" style={{ marginLeft: "auto" }} role="group" aria-label="Was this helpful?">
            <button className="btn icon-btn" aria-pressed={rating === 1} aria-label="Helpful" onClick={() => rate(1)}
              style={rating === 1 ? { color: "var(--color-success)", borderColor: "currentColor" } : undefined}><ThumbUpIcon /></button>
            <button className="btn icon-btn" aria-pressed={rating === -1} aria-label="Not helpful" onClick={() => rate(-1)}
              style={rating === -1 ? { color: "var(--color-destructive)", borderColor: "currentColor" } : undefined}><ThumbDownIcon /></button>
          </span>
        )}
      </div>
      {rating !== null && <p className="small muted" role="status" style={{ marginTop: 8 }}>Thanks — noted.</p>}
    </section>
  );
}
