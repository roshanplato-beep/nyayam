import type { Lang } from "@/lib/types";

/** "auto": the language is not known yet; detect it from the speech. */
export type ListenLanguage = Lang | "auto";

export type AudioInput = { kind: "microphone" } | { kind: "blob"; blob: Blob };

export interface ListenResult {
  ok: boolean;
  text: string;
  /** The language the speech service detected, when it reports one. */
  language?: Lang;
  reason?: "no-speech" | "blocked" | "unsupported" | "aborted" | "error" | "key not set";
}

export interface SpeakResult {
  spoken: boolean;
  /** "barge-in": the person started talking, so Nyayam stopped to listen. */
  reason?: "no-voice" | "unsupported" | "interrupted" | "barge-in";
}

export interface SpeechService {
  listen(audio: AudioInput, language: ListenLanguage): Promise<ListenResult>;
  speak(text: string, language: Lang, opts?: { rate?: number }): Promise<SpeakResult>;
  cancel(): void;
  hasVoice(language: Lang): Promise<boolean>;
  /** Called when the recording ends and the speech is being turned into words. */
  setOnThinking?(cb: (() => void) | null): void;
  readonly provider: "wispr" | "browser";
}

export type MicState = "granted" | "blocked" | "unsupported" | "unknown";
