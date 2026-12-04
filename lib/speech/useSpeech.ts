/**
 * React hook for speech. Use only from client components ("use client").
 * It asks /api/providers once whether Wispr (listening) and ElevenLabs (speaking) are set
 * up; otherwise it uses the browser's own speech recognition and voices.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/types";
import { detectMicState } from "./browser";
import { createSpeechService } from "./index";
import { startBargeIn } from "./bargeIn";
import type { ListenResult, MicState, SpeakResult, SpeechService, ListenLanguage } from "./types";

export type SpeechState = "idle" | "listening" | "thinking" | "speaking";
type SttProvider = "wispr" | "browser";

export interface UseSpeech {
  state: SpeechState;
  micState: MicState;
  provider: SttProvider;
  speak(text: string, lang: Lang, rate?: number, opts?: { bargeIn?: boolean }): Promise<SpeakResult>;
  listen(lang: ListenLanguage): Promise<ListenResult>;
  cancel(): void;
  hasVoice(lang: Lang): Promise<boolean>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function wisprUsable(body: unknown): boolean {
  if (!isRecord(body) || !isRecord(body.stt)) return false;
  // Any server listening service (Wispr, Gemini or Sarvam) uses the recorder that posts to /api/stt.
  return typeof body.stt.provider === "string" && body.stt.provider !== "browser" && body.stt.status !== "key not set";
}

function cloudVoiceUsable(body: unknown): boolean {
  if (!isRecord(body) || !isRecord(body.tts)) return false;
  return typeof body.tts.provider === "string" && body.tts.provider !== "browser" && body.tts.status !== "key not set";
}

interface Providers {
  stt: SttProvider;
  cloudVoice: boolean;
}

/** Shared by every component on the page: /api/providers is fetched once. */
let providerPromise: Promise<Providers> | null = null;

function loadProviders(): Promise<Providers> {
  if (providerPromise === null) {
    providerPromise = fetch("/api/providers", { cache: "no-store" })
      .then(async (res): Promise<unknown> => (res.ok ? await res.json() : null))
      .then((body): Providers => ({ stt: wisprUsable(body) ? "wispr" : "browser", cloudVoice: cloudVoiceUsable(body) }))
      .catch((): Providers => ({ stt: "browser", cloudVoice: false }));
  }
  return providerPromise;
}

export function useSpeech(): UseSpeech {
  const [state, setState] = useState<SpeechState>("idle");
  const [micState, setMicState] = useState<MicState>("unknown");
  const [provider, setProvider] = useState<SttProvider>("browser");
  const [cloudVoice, setCloudVoice] = useState(false);
  const serviceRef = useRef<SpeechService | null>(null);
  const opRef = useRef(0);
  const cloudRef = useRef(false);

  useEffect(() => {
    let alive = true;
    void loadProviders().then((p) => {
      if (!alive) return;
      setProvider(p.stt);
      setCloudVoice(p.cloudVoice);
    });
    void detectMicState().then((m) => {
      if (alive) setMicState(m);
    });
    return () => {
      alive = false;
      serviceRef.current?.cancel();
    };
  }, []);

  const getService = useCallback((): SpeechService => {
    const current = serviceRef.current;
    if (current !== null && current.provider === provider && cloudRef.current === cloudVoice) return current;
    current?.cancel();
    const next = createSpeechService(provider, cloudVoice);
    serviceRef.current = next;
    cloudRef.current = cloudVoice;
    return next;
  }, [provider, cloudVoice]);

  const speak = useCallback(
    async (text: string, lang: Lang, rate?: number, opts?: { bargeIn?: boolean }): Promise<SpeakResult> => {
      const op = ++opRef.current;
      setState("speaking");
      let barged = false;
      let stopMonitor: () => void = () => undefined;
      if (opts?.bargeIn) {
        void startBargeIn(() => {
          if (opRef.current !== op) return;
          barged = true;
          serviceRef.current?.cancel();
        }).then((stop) => {
          if (opRef.current === op) stopMonitor = stop;
          else stop();
        });
      }
      try {
        // The service stops any listening before it speaks.
        const r = await getService().speak(text, lang, { rate });
        return barged ? { spoken: false, reason: "barge-in" } : r;
      } finally {
        stopMonitor();
        if (opRef.current === op) setState("idle");
      }
    },
    [getService],
  );

  const listen = useCallback(
    async (lang: ListenLanguage): Promise<ListenResult> => {
      const op = ++opRef.current;
      setState("listening");
      try {
        const service = getService();
        service.setOnThinking?.(() => {
          if (opRef.current === op) setState("thinking");
        });
        // The service cancels and waits out any speech before it listens.
        const result = await service.listen({ kind: "microphone" }, lang);
        if (result.ok) {
          setMicState("granted");
        } else if (result.reason === "blocked") {
          setMicState("blocked");
        } else if (result.reason === "key not set" && service.provider === "wispr") {
          providerPromise = Promise.resolve({ stt: "browser", cloudVoice });
          setProvider("browser");
        } else if (result.reason === "error" || result.reason === "unsupported") {
          void detectMicState().then(setMicState);
        }
        return result;
      } finally {
        if (opRef.current === op) setState("idle");
      }
    },
    [getService],
  );

  const cancel = useCallback((): void => {
    opRef.current++;
    serviceRef.current?.cancel();
    setState("idle");
  }, []);

  const hasVoice = useCallback((lang: Lang): Promise<boolean> => getService().hasVoice(lang), [getService]);

  return { state, micState, provider, speak, listen, cancel, hasVoice };
}
