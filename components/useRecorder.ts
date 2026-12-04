"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_MS = 25_000; // Sarvam's REST STT accepts clips under 30 s
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

/** Microphone capture with MediaRecorder. Low bitrate keeps uploads small on slow networks. */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const resolver = useRef<((b: Blob | null) => void) | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAutoStop = useRef<((b: Blob | null) => void) | null>(null);

  const cleanup = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    if (autoStop.current) clearTimeout(autoStop.current);
    recRef.current?.stream.getTracks().forEach((t) => t.stop());
    recRef.current = null;
    setRecording(false);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const stop = useCallback((): Promise<Blob | null> => {
    const rec = recRef.current;
    if (!rec || rec.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      resolver.current = resolve;
      rec.stop();
    });
  }, []);

  /** Starts recording. `whenAutoStopped` receives the clip if the 25 s limit stops it. */
  const start = useCallback(async (whenAutoStopped?: (b: Blob | null) => void): Promise<string | null> => {
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return "This browser can't record audio. Please type your question instead.";
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch {
      return "Microphone permission is needed. Allow it in your browser settings, or type instead.";
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
    chunks.current = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    rec.onstop = () => {
      const blob = chunks.current.length ? new Blob(chunks.current, { type: rec.mimeType || mimeType || "audio/webm" }) : null;
      chunks.current = [];
      cleanup();
      const r = resolver.current ?? onAutoStop.current;
      resolver.current = null;
      onAutoStop.current = null;
      r?.(blob);
    };
    recRef.current = rec;
    onAutoStop.current = whenAutoStopped ?? null;
    rec.start(1000);
    setRecording(true);
    setElapsed(0);
    const began = Date.now();
    timer.current = setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 250);
    autoStop.current = setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, MAX_MS);
    return null;
  }, [cleanup]);

  return { recording, elapsed, start, stop, maxSeconds: MAX_MS / 1000 };
}
