/**
 * Server-side calls to the speech and language providers. Each function does exactly what the
 * provider's official docs show (read 2026-11-30) and returns null on any failure, so the
 * routes can fall through to the next provider. Keys are passed in; nothing here logs them.
 *
 * - Wispr Flow  https://api-docs.wisprflow.ai/rest_api_transcribe
 * - Gemini      https://aistudio.google.com/docs/audio (generateContent, inline audio, JSON schema)
 * - Sarvam STT  https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api
 * - Sarvam TTS  https://docs.sarvam.ai/api-reference/text-to-speech/convert
 * - ElevenLabs  https://elevenlabs.io/docs/api-reference/text-to-speech/stream
 */
import { z } from "zod";
import { LANGS, SPEAKING_LANGS, SPEECH_TAGS, type Lang } from "@/lib/types";

export type ListenLang = Lang | "auto";
export interface Heard {
  text: string;
  language?: Lang;
}

/** Per request. Sarvam answers in about a second; a slow service must not hold the person up. */
const STT_TIMEOUT_MS = 10_000;
/** Gemini: each model at most this long, and all models together at most GEMINI_BUDGET_MS. */
const GEMINI_MODEL_TIMEOUT_MS = 8_000;
const GEMINI_BUDGET_MS = 12_000;
const TTS_TIMEOUT_MS = 25_000;

const LANGUAGE_NAMES: Record<Lang, string> = {
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  ml: "Malayalam",
  en: "English",
};

function asLang(code: string | null | undefined): Lang | undefined {
  const short = (code ?? "").toLowerCase().split("-")[0] ?? "";
  return (LANGS as readonly string[]).includes(short) ? (short as Lang) : undefined;
}

function heard(text: string, language: Lang | undefined): Heard {
  return language ? { text: text.trim(), language } : { text: text.trim() };
}

// ---------------------------------------------------------------------------
// Listening
// ---------------------------------------------------------------------------

const WisprReply = z.object({ text: z.string(), detected_language: z.string().nullish() });

export async function transcribeWispr(key: string, wav: Uint8Array, lang: ListenLang): Promise<Heard | null> {
  const res = await fetch("https://platform-api.wisprflow.ai/api/v1/dash/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      audio: Buffer.from(wav).toString("base64"),
      // A list of one forces that language; a longer list restricts detection to it.
      language: lang === "auto" ? [...SPEAKING_LANGS] : [lang],
      context: { app: { type: "other" } },
    }),
    signal: AbortSignal.timeout(STT_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const parsed = WisprReply.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return null;
  return heard(parsed.data.text, asLang(parsed.data.detected_language));
}

const GeminiReply = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) }))
    .min(1),
});

/**
 * generateContent with a JSON answer; returns the model's JSON text, or null. `models` are
 * tried in order; a busy (503) or rate-limited (429) model hands over to the next.
 */
export async function geminiJson(
  key: string,
  models: string | readonly string[],
  parts: unknown[],
  schema?: unknown,
  /** Reading a photo of a form takes longer than a short sentence. */
  timing: { perModelMs: number; budgetMs: number } = { perModelMs: GEMINI_MODEL_TIMEOUT_MS, budgetMs: GEMINI_BUDGET_MS },
): Promise<string | null> {
  const started = Date.now();
  for (const model of typeof models === "string" ? [models] : models) {
    const left = timing.budgetMs - (Date.now() - started);
    if (left < 1_000) break;
    const res = await geminiOnce(key, model, parts, schema, Math.min(timing.perModelMs, left));
    if (res === "busy") continue;
    return res;
  }
  return null;
}

async function geminiOnce(key: string, model: string, parts: unknown[], schema: unknown, timeoutMs: number): Promise<string | null | "busy"> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts }],
      generation_config: schema
        ? { response_mime_type: "application/json", response_schema: schema }
        : { response_mime_type: "application/json" },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  } catch {
    return "busy"; // timed out or unreachable: try the next model
  }
  if (res.status === 503 || res.status === 429) return "busy";
  if (!res.ok) return null;
  const parsed = GeminiReply.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return null;
  const text = parsed.data.candidates[0]?.content.parts.map((p) => p.text ?? "").join("") ?? "";
  return text.trim() ? text : null;
}

const GeminiHeard = z.object({ transcript: z.string(), language: z.string() });

export async function transcribeGemini(key: string, model: string | readonly string[], wav: Uint8Array, lang: ListenLang): Promise<Heard | null> {
  const which =
    lang === "auto"
      ? "The speaker uses Tamil, Hindi, Telugu or English, often mixing English words into the others."
      : `The speaker is speaking ${LANGUAGE_NAMES[lang]}, possibly with some English words mixed in.`;
  const prompt = [
    "Transcribe this short recording exactly as spoken. Do not translate, summarise or add anything.",
    which,
    "Write Tamil in Tamil script, Hindi in Devanagari, Telugu in Telugu script, and English words in English letters.",
    'Reply with JSON: {"transcript": the words, "language": the main language as one of ta, hi, te, kn, ml, en, other}.',
    'If nothing is said, reply {"transcript": "", "language": "other"}.',
  ].join(" ");
  const raw = await geminiJson(
    key,
    model,
    [{ text: prompt }, { inline_data: { mime_type: "audio/wav", data: Buffer.from(wav).toString("base64") } }],
    {
      type: "OBJECT",
      properties: {
        transcript: { type: "STRING" },
        language: { type: "STRING", enum: ["ta", "hi", "te", "kn", "ml", "en", "other"] },
      },
      required: ["transcript", "language"],
    },
  );
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = GeminiHeard.safeParse(value);
  if (!parsed.success) return null;
  return heard(parsed.data.transcript, asLang(parsed.data.language));
}

const SarvamHeard = z.object({ transcript: z.string(), language_code: z.string().nullish() });

export async function transcribeSarvam(key: string, wav: Uint8Array, lang: ListenLang): Promise<Heard | null> {
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(wav)], { type: "audio/wav" }), "speech.wav");
  form.append("model", "saaras:v4");
  form.append("mode", "transcribe");
  // "unknown" asks Sarvam to detect the language from the audio.
  form.append("language_code", lang === "auto" ? "unknown" : SPEECH_TAGS[lang]);
  const res = await fetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers: { "api-subscription-key": key },
    body: form,
    signal: AbortSignal.timeout(STT_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const parsed = SarvamHeard.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return null;
  return heard(parsed.data.transcript, asLang(parsed.data.language_code));
}

// ---------------------------------------------------------------------------
// Speaking
// ---------------------------------------------------------------------------

export async function speakElevenlabs(key: string, voice: string, model: string, text: string, lang: Lang): Promise<ArrayBuffer | null> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_128`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model, language_code: lang }),
    signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const audio = await res.arrayBuffer();
  return audio.byteLength > 0 ? audio : null;
}

const SarvamSpoken = z.object({ audios: z.array(z.string()).min(1) });

export async function speakSarvam(key: string, speaker: string, text: string, lang: Lang): Promise<ArrayBuffer | null> {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: SPEECH_TAGS[lang],
      model: "bulbul:v3",
      speaker,
      output_audio_codec: "mp3",
    }),
    signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const parsed = SarvamSpoken.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return null;
  const bytes = Buffer.concat(parsed.data.audios.map((a) => Buffer.from(a, "base64")));
  if (bytes.byteLength === 0) return null;
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
