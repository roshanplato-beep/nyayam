/**
 * Wispr Flow speech-to-text, through our own /api/stt route (the key stays on
 * the server). The microphone is recorded with MediaRecorder; an AnalyserNode
 * stops the recording after a pause (max 20 s). The recording is converted to
 * 16 kHz mono WAV, which is the format Wispr's REST API documents.
 * Speaking uses the browser's speechSynthesis.
 */
import { LANGS, type Lang } from "@/lib/types";
import { MAX_LISTEN_MS, hasVoiceFor, speakText, stopSpeaking, stopSpeakingAndWait } from "./browser";
import type { AudioInput, ListenResult, SpeakResult, SpeechService, ListenLanguage } from "./types";

/** Stop this long after the last sound once speech has started. */
export const SILENCE_MS = 1_500;
/** Give up if nothing is heard for this long. */
export const NO_SPEECH_MS = 7_000;
/** RMS level that always counts as voice is at least this. */
const MIN_VOICE_RMS = 0.01;
const METER_INTERVAL_MS = 100;
const CALIBRATION_FRAMES = 3;
const UPLOAD_TIMEOUT_MS = 30_000;
export const WAV_SAMPLE_RATE = 16_000;

type Reason = NonNullable<ListenResult["reason"]>;
const fail = (reason: Reason): ListenResult => ({ ok: false, text: "", reason });

type Recording = { ok: true; blob: Blob } | { ok: false; result: ListenResult };

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const ascii = (offset: number, s: string): void => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

/** Decode any recorded audio and resample it to 16 kHz mono WAV. */
export async function toWav16k(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close().catch(() => undefined);
  }
  const length = Math.max(1, Math.ceil(decoded.duration * WAV_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, length, WAV_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  return new Blob([encodeWav(rendered.getChannelData(0), WAV_SAMPLE_RATE)], { type: "audio/wav" });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export class WisprSpeechService implements SpeechService {
  readonly provider = "wispr" as const;
  private recording: { abort: () => void } | null = null;
  private upload: AbortController | null = null;
  private uploadCancelled = false;

  async listen(audio: AudioInput, language: ListenLanguage): Promise<ListenResult> {
    this.stopListening();
    await stopSpeakingAndWait(); // never listen while speaking
    let blob: Blob;
    if (audio.kind === "blob") {
      blob = audio.blob;
    } else {
      const rec = await this.record();
      if (!rec.ok) return rec.result;
      blob = rec.blob;
    }
    this.onThinking?.();
    return this.transcribe(blob, language);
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

  private onThinking: (() => void) | null = null;

  setOnThinking(cb: (() => void) | null): void {
    this.onThinking = cb;
  }

  private stopListening(): void {
    const rec = this.recording;
    this.recording = null;
    if (rec) rec.abort();
    const upload = this.upload;
    this.upload = null;
    if (upload) {
      this.uploadCancelled = true;
      upload.abort();
    }
  }

  private async record(): Promise<Recording> {
    if (
      typeof navigator === "undefined" ||
      typeof navigator.mediaDevices?.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined" ||
      typeof AudioContext === "undefined"
    ) {
      return { ok: false, result: fail("unsupported") };
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") return { ok: false, result: fail("blocked") };
      if (name === "NotFoundError" || name === "OverconstrainedError") return { ok: false, result: fail("unsupported") };
      return { ok: false, result: fail("error") };
    }

    return new Promise<Recording>((resolve) => {
      let settled = false;
      const done = (r: Recording): void => {
        if (settled) return;
        settled = true;
        resolve(r);
      };

      const ctx = new AudioContext();
      void ctx.resume().catch(() => undefined);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const frame = new Float32Array(analyser.fftSize);

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => undefined);
        done({ ok: false, result: fail("unsupported") });
        return;
      }
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      let aborted = false;
      let heardSpeech = false;
      let lastVoiceAt = 0;
      let noiseFloor = 0;
      let calibrated = 0;

      const session = {
        abort: (): void => {
          aborted = true;
          stop();
        },
      };
      const cleanup = (): void => {
        clearInterval(meter);
        clearTimeout(cap);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => undefined);
        if (this.recording === session) this.recording = null;
      };
      const stop = (): void => {
        if (recorder.state !== "inactive") recorder.stop();
      };

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        cleanup();
        if (aborted) done({ ok: false, result: fail("aborted") });
        else if (!heardSpeech || chunks.length === 0) done({ ok: false, result: fail("no-speech") });
        else done({ ok: true, blob: new Blob(chunks, { type: recorder.mimeType || "audio/webm" }) });
      };
      recorder.onerror = () => {
        cleanup();
        done({ ok: false, result: fail("error") });
      };

      const meter = setInterval(() => {
        analyser.getFloatTimeDomainData(frame);
        let sum = 0;
        for (const v of frame) sum += v * v;
        const rms = Math.sqrt(sum / frame.length);
        const now = Date.now();
        if (calibrated < CALIBRATION_FRAMES) {
          noiseFloor = Math.min(0.05, Math.max(noiseFloor, rms));
          calibrated++;
          return;
        }
        if (rms > Math.max(MIN_VOICE_RMS, noiseFloor * 2.5)) {
          heardSpeech = true;
          lastVoiceAt = now;
        }
        if (heardSpeech ? now - lastVoiceAt > SILENCE_MS : now - startedAt > NO_SPEECH_MS) stop();
      }, METER_INTERVAL_MS);
      const cap = setTimeout(stop, MAX_LISTEN_MS);

      this.recording = session;
      try {
        recorder.start(250);
      } catch {
        cleanup();
        done({ ok: false, result: fail("error") });
      }
    });
  }

  private async transcribe(blob: Blob, language: ListenLanguage): Promise<ListenResult> {
    let wav: Blob;
    try {
      wav = await toWav16k(blob);
    } catch {
      return fail("error");
    }
    const form = new FormData();
    form.append("audio", wav, "speech.wav");
    form.append("lang", language);

    const controller = new AbortController();
    this.upload = controller;
    this.uploadCancelled = false;
    const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
    try {
      const res = await fetch("/api/stt", { method: "POST", body: form, signal: controller.signal });
      const body: unknown = await res.json().catch(() => null);
      if (res.status === 503 && isRecord(body) && body.status === "key not set") return fail("key not set");
      if (!res.ok) return fail("error");
      const text = isRecord(body) && typeof body.text === "string" ? body.text.trim() : "";
      const detected = isRecord(body) && typeof body.language === "string" ? body.language : "";
      const language: Lang | undefined = (LANGS as readonly string[]).includes(detected) ? (detected as Lang) : undefined;
      if (text.length === 0) return fail("no-speech");
      return language ? { ok: true, text, language } : { ok: true, text };
    } catch {
      return fail(this.uploadCancelled ? "aborted" : "error");
    } finally {
      clearTimeout(timer);
      if (this.upload === controller) this.upload = null;
    }
  }
}
