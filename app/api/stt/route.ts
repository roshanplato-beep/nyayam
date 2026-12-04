/**
 * POST /api/stt — multipart form: `audio` (16 kHz mono WAV) and `lang` (a language code, or "auto"
 * to detect which of the speaking languages was used).
 *
 * Listening services are tried in order (Wispr Flow, Sarvam, Gemini by default; STT_ORDER changes
 * it), using only those whose key is set; a failure hands over to the next. The audio is only held
 * in memory for the request and is never stored. Nyayam adds: a signed-in session, per-user and
 * per-IP rate limits, and error logging.
 *   200 → { text, language?, provider }    503 → { status: "key not set" }    502 → all failed
 */
import { z } from "zod";
import { LANGS } from "@/lib/types";
import { providerConfig, recordProviderResult, resolveGeminiModels, resolveSttChain, sttKeyFor, type RemoteStt } from "@/config/providers";
import { transcribeGemini, transcribeSarvam, transcribeWispr, type Heard, type ListenLang } from "@/lib/server/speechProviders";
import { fail, json, withUser } from "@/lib/api";
import { LIMITS, log } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The client sends at most 20 s of 16 kHz 16-bit mono (~640 KB). */
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const LangSchema = z.union([z.enum(LANGS), z.literal("auto")]);

function isWav(bytes: Uint8Array): boolean {
  if (bytes.length < 44) return false;
  const tag = (o: number): string => String.fromCharCode(bytes[o] ?? 0, bytes[o + 1] ?? 0, bytes[o + 2] ?? 0, bytes[o + 3] ?? 0);
  return tag(0) === "RIFF" && tag(8) === "WAVE";
}

async function transcribeWith(p: RemoteStt, key: string, wav: Uint8Array, lang: ListenLang): Promise<Heard | null> {
  switch (p) {
    case "wispr":
      return transcribeWispr(key, wav, lang);
    case "gemini":
      return transcribeGemini(key, resolveGeminiModels(process.env), wav, lang);
    case "sarvam":
      return transcribeSarvam(key, wav, lang);
  }
}

export async function POST(req: Request): Promise<Response> {
  return withUser(req, [LIMITS.voiceUser], async () => {
    const env = process.env;
    const chain = resolveSttChain(env, providerConfig);
    if (chain.length === 0) return json({ status: "key not set" }, 503);

    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_AUDIO_BYTES + 64 * 1024) return fail(413, "Recording is too long.");

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return fail(400, "Expected multipart form data.");
    }
    const lang = LangSchema.safeParse(form.get("lang"));
    if (!lang.success) return fail(400, "Unknown language.");
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) return fail(400, "Missing audio.");
    if (audio.size > MAX_AUDIO_BYTES) return fail(413, "Recording is too long.");
    const wav = new Uint8Array(await audio.arrayBuffer());
    if (!isWav(wav)) return fail(415, "Audio must be WAV.");

    let silence = false;
    for (const p of chain) {
      const key = sttKeyFor(env, p);
      if (key === null) continue;
      let result: Heard | null = null;
      try {
        result = await transcribeWith(p, key, wav, lang.data);
      } catch {
        result = null;
      }
      if (result === null) {
        recordProviderResult(p, false);
        log("warn", "stt_provider_failed", { provider: p });
        continue;
      }
      recordProviderResult(p, true);
      if (result.text.length === 0) {
        silence = true; // the service worked but heard nothing; another one will not hear more
        break;
      }
      return json({ ...result, provider: p });
    }
    if (silence) return json({ text: "", provider: chain[0] });
    log("error", "stt_all_failed", { chain });
    return json({ status: "error", reason: "every speech service failed" }, 502);
  });
}
