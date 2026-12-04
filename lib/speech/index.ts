import { BrowserSpeechService } from "./browser";
import { speakCloud, stopCloud } from "./cloudVoice";
import type { AudioInput, ListenLanguage, ListenResult, SpeakResult, SpeechService } from "./types";
import { WisprSpeechService } from "./wispr";
import type { Lang } from "@/lib/types";

export type { AudioInput, ListenResult, MicState, SpeakResult, SpeechService } from "./types";
export { detectMicState, findVoice } from "./browser";

/**
 * Speaks with the natural cloud voice (ElevenLabs) and falls back to the inner service's browser
 * voice for any line the cloud cannot give. Listening is the inner service's; it always stops
 * the cloud clip first, so Nyayam never listens while it is speaking.
 */
class CloudVoiceService implements SpeechService {
  constructor(private readonly inner: SpeechService) {}

  get provider(): SpeechService["provider"] {
    return this.inner.provider;
  }

  listen(audio: AudioInput, language: ListenLanguage): Promise<ListenResult> {
    stopCloud();
    return this.inner.listen(audio, language);
  }

  async speak(text: string, language: Lang, opts?: { rate?: number }): Promise<SpeakResult> {
    this.inner.cancel(); // never speak while listening
    const r = await speakCloud(text, language, opts?.rate ?? 1);
    if (r && (r.spoken || r.reason === "interrupted")) return r;
    return this.inner.speak(text, language, opts);
  }

  cancel(): void {
    stopCloud();
    this.inner.cancel();
  }

  setOnThinking(cb: (() => void) | null): void {
    this.inner.setOnThinking?.(cb);
  }

  async hasVoice(): Promise<boolean> {
    return true;
  }
}

/** One interface for every provider: listen(audio, language) and speak(text, language). */
export function createSpeechService(sttProvider: "wispr" | "browser", cloudVoice = false): SpeechService {
  const inner = sttProvider === "wispr" ? new WisprSpeechService() : new BrowserSpeechService();
  return cloudVoice ? new CloudVoiceService(inner) : inner;
}
