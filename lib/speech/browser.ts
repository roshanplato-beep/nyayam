/**
 * Browser speech: SpeechRecognition (webkitSpeechRecognition in Chrome) for
 * listening and speechSynthesis for speaking. Every `window` / `navigator`
 * access is guarded so this module can be imported during server rendering.
 */
import { SPEAKING_LANGS, SPEECH_TAGS, type Lang } from "@/lib/types";
import type { AudioInput, ListenResult, MicState, SpeakResult, SpeechService, ListenLanguage } from "./types";

/* ------------------------------------------------------------------ */
/* Minimal SpeechRecognition types (not in every TypeScript DOM lib).  */
/* ------------------------------------------------------------------ */

interface RecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternative | undefined;
}
interface RecognitionResultList {
  readonly length: number;
  readonly [index: number]: RecognitionResult | undefined;
}
interface RecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: RecognitionResultList;
}
interface RecognitionErrorEvent extends Event {
  readonly error: string;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

interface RecognitionWindow {
  SpeechRecognition?: RecognitionCtor;
  webkitSpeechRecognition?: RecognitionCtor;
}

/** Longest a single listen may run, in milliseconds. */
export const MAX_LISTEN_MS = 20_000;
/** How long to wait for Chrome's asynchronous voice list. */
export const VOICE_WAIT_MS = 1_500;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as RecognitionWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isRecognitionSupported(): boolean {
  return recognitionCtor() !== null;
}

function mapRecognitionError(code: string): NonNullable<ListenResult["reason"]> {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "blocked";
    case "no-speech":
      return "no-speech";
    case "aborted":
      return "aborted";
    case "language-not-supported":
      return "unsupported";
    default:
      // "audio-capture" (no microphone), "network", "bad-grammar", ...
      return "error";
  }
}

/* ------------------------------------------------------------------ */
/* Microphone state                                                    */
/* ------------------------------------------------------------------ */

/** Best-effort microphone state without prompting the person. */
export async function detectMicState(): Promise<MicState> {
  if (typeof navigator === "undefined") return "unknown";
  const media = navigator.mediaDevices as MediaDevices | undefined;
  if (!media || typeof media.getUserMedia !== "function") return "unsupported";
  if (typeof media.enumerateDevices === "function") {
    try {
      const devices = await media.enumerateDevices();
      if (devices.length > 0 && !devices.some((d) => d.kind === "audioinput")) return "unsupported";
    } catch {
      // Ignore: fall through to the permission check.
    }
  }
  const permissions = navigator.permissions as Permissions | undefined;
  if (!permissions || typeof permissions.query !== "function") return "unknown";
  try {
    const status = await permissions.query({ name: "microphone" as PermissionName });
    if (status.state === "granted") return "granted";
    if (status.state === "denied") return "blocked";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/* ------------------------------------------------------------------ */
/* Text-to-speech (shared by both services)                            */
/* ------------------------------------------------------------------ */

function synth(): SpeechSynthesis | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  if (typeof SpeechSynthesisUtterance === "undefined") return null;
  return window.speechSynthesis;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** After one full wait with no voices, later calls do not wait again (devices with no voices stay fast). */
let waitedForVoices = false;

/** Voices, waiting up to `timeoutMs` for Chrome's `voiceschanged` (only the first time). */
export function loadVoices(timeoutMs: number = VOICE_WAIT_MS): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length > 0 || waitedForVoices) return Promise.resolve(now);
  return new Promise((resolve) => {
    waitedForVoices = true;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      s.removeEventListener("voiceschanged", onChange);
      resolve(s.getVoices());
    };
    const onChange = (): void => {
      if (s.getVoices().length > 0) finish();
    };
    s.addEventListener("voiceschanged", onChange);
    const timer = setTimeout(finish, timeoutMs);
  });
}

function normTag(tag: string): string {
  return tag.trim().replace(/_/g, "-").toLowerCase();
}

/**
 * A voice for this language, or null. Exact tag ("ta-IN") first, then any
 * voice of the same base language ("ta", "ta-LK"). Never another language.
 */
export function findVoice<V extends { readonly lang: string }>(voices: readonly V[], lang: Lang): V | null {
  const exact = normTag(SPEECH_TAGS[lang]);
  const byExact = voices.find((v) => normTag(v.lang) === exact);
  if (byExact) return byExact;
  return voices.find((v) => normTag(v.lang).split("-")[0] === lang) ?? null;
}

export async function hasVoiceFor(lang: Lang): Promise<boolean> {
  return findVoice(await loadVoices(), lang) !== null;
}

function clampRate(rate: number | undefined): number {
  if (rate === undefined || !Number.isFinite(rate)) return 1;
  return Math.min(1.5, Math.max(0.5, rate));
}

function mapSynthesisError(code: string): SpeakResult {
  switch (code) {
    case "canceled":
    case "interrupted":
      return { spoken: false, reason: "interrupted" };
    case "language-unavailable":
    case "voice-unavailable":
      return { spoken: false, reason: "no-voice" };
    default:
      // "not-allowed" (autoplay policy), "synthesis-failed", "audio-busy", ...
      return { spoken: false, reason: "unsupported" };
  }
}

/** Kept in module scope: Chrome can garbage-collect an utterance and never fire `end`. */
let currentUtterance: SpeechSynthesisUtterance | null = null;
let interruptCurrent: (() => void) | null = null;

/** Stop any speech now; the pending speak() resolves `interrupted`. */
export function stopSpeaking(): void {
  const s = synth();
  const interrupt = interruptCurrent;
  interruptCurrent = null;
  if (interrupt) interrupt();
  if (s && (s.speaking || s.pending)) s.cancel();
}

/** Stop speech and wait (≤500 ms) until the engine reports silence. */
export async function stopSpeakingAndWait(): Promise<void> {
  stopSpeaking();
  const s = synth();
  if (!s) return;
  const until = Date.now() + 500;
  while ((s.speaking || s.pending) && Date.now() < until) await sleep(25);
}

export async function speakText(text: string, lang: Lang, rate?: number): Promise<SpeakResult> {
  const s = synth();
  if (!s) return { spoken: false, reason: "unsupported" };
  const voice = findVoice(await loadVoices(), lang);
  if (!voice) return { spoken: false, reason: "no-voice" };
  const hadSpeech = s.speaking || s.pending || interruptCurrent !== null;
  stopSpeaking();
  if (hadSpeech) await sleep(60); // Chrome drops a speak() issued right after cancel().
  if (text.trim().length === 0) return { spoken: true };

  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = clampRate(rate);
  currentUtterance = u;

  return new Promise<SpeakResult>((resolve) => {
    let settled = false;
    let started = false;
    const startedAt = Date.now();
    const hardCapMs = 15_000 + text.length * 150;
    const settle = (result: SpeakResult): void => {
      if (settled) return;
      settled = true;
      clearInterval(watchdog);
      if (currentUtterance === u) currentUtterance = null;
      if (interruptCurrent === interrupt) interruptCurrent = null;
      u.onend = null;
      u.onerror = null;
      u.onstart = null;
      resolve(result);
    };
    const interrupt = (): void => settle({ spoken: false, reason: "interrupted" });
    interruptCurrent = interrupt;
    u.onstart = () => {
      started = true;
    };
    u.onend = () => settle({ spoken: true });
    u.onerror = (event) => settle(mapSynthesisError(event.error));
    // Watchdog for engines that never fire `end` (a known Chrome issue).
    const watchdog = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed > hardCapMs) {
        s.cancel();
        settle({ spoken: started, ...(started ? {} : { reason: "unsupported" as const }) });
      } else if (elapsed > 1_500 && !s.speaking && !s.pending) {
        settle(started ? { spoken: true } : { spoken: false, reason: "unsupported" });
      }
    }, 250);
    s.speak(u);
  });
}

/* ------------------------------------------------------------------ */
/* The browser SpeechService                                           */
/* ------------------------------------------------------------------ */

export class BrowserSpeechService implements SpeechService {
  readonly provider = "browser" as const;
  private active: { rec: Recognition; finish: (r: ListenResult) => void } | null = null;

  async listen(audio: AudioInput, language: ListenLanguage): Promise<ListenResult> {
    this.stopListening();
    await stopSpeakingAndWait(); // never listen while speaking
    if (audio.kind === "blob") return { ok: false, text: "", reason: "unsupported" };
    const Ctor = recognitionCtor();
    if (!Ctor) return { ok: false, text: "", reason: "unsupported" };

    return new Promise<ListenResult>((resolve) => {
      const rec = new Ctor();
      rec.lang = SPEECH_TAGS[language === "auto" ? deviceSpeakingLang() : language];
      rec.continuous = false; // the engine ends the session on silence
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      let transcript = "";
      let errorReason: NonNullable<ListenResult["reason"]> | null = null;
      let settled = false;
      const finish = (result: ListenResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(cap);
        clearTimeout(afterStop);
        if (this.active?.rec === rec) this.active = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        resolve(result);
      };
      const fromCollected = (): ListenResult => {
        const text = transcript.trim();
        if (text.length > 0) return { ok: true, text };
        return { ok: false, text: "", reason: errorReason ?? "no-speech" };
      };

      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const alt = result?.[0];
          if (result?.isFinal && alt) transcript = `${transcript} ${alt.transcript}`.trim();
        }
      };
      rec.onerror = (event) => {
        errorReason = mapRecognitionError(event.error);
      };
      rec.onend = () => finish(fromCollected());

      let afterStop: ReturnType<typeof setTimeout> | undefined;
      const cap = setTimeout(() => {
        try {
          rec.stop();
        } catch {
          // Already stopped.
        }
        afterStop = setTimeout(() => finish(fromCollected()), 1_000);
      }, MAX_LISTEN_MS);

      this.active = { rec, finish };
      try {
        rec.start();
      } catch {
        finish({ ok: false, text: "", reason: "error" });
      }
    });
  }

  speak(text: string, language: Lang, opts?: { rate?: number }): Promise<SpeakResult> {
    this.stopListening(); // never speak while listening
    return speakText(text, language, opts?.rate);
  }

  cancel(): void {
    this.stopListening();
    stopSpeaking();
  }

  hasVoice(language: Lang): Promise<boolean> {
    return hasVoiceFor(language);
  }

  private stopListening(): void {
    const active = this.active;
    if (!active) return;
    this.active = null;
    try {
      active.rec.abort();
    } catch {
      // Already ended.
    }
    active.finish({ ok: false, text: "", reason: "aborted" });
  }
}

/**
 * The browser recogniser must be told a language before it listens. With no language chosen,
 * use the first of the phone's own languages that Nyayam speaks, else Indian English. Wispr Flow,
 * when set up, detects the language from the audio instead.
 */
export function deviceSpeakingLang(): Lang {
  if (typeof navigator === "undefined") return "en";
  const prefs = navigator.languages && navigator.languages.length > 0 ? navigator.languages : [navigator.language];
  for (const tag of prefs) {
    const code = (tag ?? "").toLowerCase().split("-")[0];
    const hit = SPEAKING_LANGS.find((l) => l === code);
    if (hit) return hit;
  }
  return "en";
}
