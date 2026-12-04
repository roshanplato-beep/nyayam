import { env } from "./env";

const BASE = "https://api.sarvam.ai";

/**
 * Speech-to-text with automatic language detection (language_code=unknown) and
 * code-mixed output (English words in Latin, Indic words in native script) — handles Tanglish.
 * The audio is streamed straight from memory to Sarvam and never stored by us.
 */
export async function transcribe(audio: Blob, filename: string): Promise<{ transcript: string; language: string | null }> {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", env.SARVAM_STT_MODEL);
  form.append("mode", "codemix");
  form.append("language_code", "unknown");

  const res = await fetch(`${BASE}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": env.SARVAM_API_KEY },
    body: form,
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Sarvam STT failed with HTTP ${res.status}`);
  const data = (await res.json()) as { transcript?: string; language_code?: string | null };
  return { transcript: (data.transcript ?? "").trim(), language: data.language_code ?? null };
}

/** Text-to-speech in the given language. Returns MP3 bytes (smaller than WAV on slow networks). */
export async function synthesize(text: string, language: string): Promise<Buffer> {
  const res = await fetch(`${BASE}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": env.SARVAM_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({
      text: clipForSpeech(text),
      language_code: language,
      model: env.SARVAM_TTS_MODEL,
      speaker: env.SARVAM_TTS_SPEAKER,
      pace: 1.0,
      speech_sample_rate: 22050,
      output_audio_codec: "mp3",
      enable_preprocessing: true,
    }),
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Sarvam TTS failed with HTTP ${res.status}`);
  const data = (await res.json()) as { audios?: string[] };
  const b64 = data.audios?.[0];
  if (!b64) throw new Error("Sarvam TTS returned no audio");
  return Buffer.from(b64, "base64");
}

/** Sarvam accepts up to 2,500 characters; cut at a sentence boundary below that. */
export function clipForSpeech(text: string, limit = 2400): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("। "), cut.lastIndexOf("? "));
  return lastStop > limit * 0.5 ? cut.slice(0, lastStop + 1) : cut;
}
