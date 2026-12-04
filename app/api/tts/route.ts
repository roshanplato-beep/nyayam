/**
 * POST /api/tts — JSON { text, lang } → audio/mpeg in a natural voice.
 *
 * Voices are tried in order, using only those whose key is set: ElevenLabs (eleven_v4), then
 * Sarvam Bulbul v3. The first that returns audio answers; a failure hands over to the next (and
 * the browser's own voice is the client-side last resort). Nyayam adds: a signed-in session and
 * per-user / per-IP rate limits, so the voice quota cannot be used as a free speech service.
 *   200 → audio/mpeg (header X-Voice-Provider)   503 → { status: "key not set" }   502 → all failed
 */
import { z } from "zod";
import { LANGS } from "@/lib/types";
import {
  elevenlabsKey,
  providerConfig,
  recordProviderResult,
  resolveElevenlabsModel,
  resolveElevenlabsVoice,
  resolveSarvamSpeaker,
  resolveTtsChain,
  sarvamKey,
} from "@/config/providers";
import { speakElevenlabs, speakSarvam } from "@/lib/server/speechProviders";
import { fail, json, parseJson, withUser } from "@/lib/api";
import { LIMITS, log } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RequestSchema = z.object({
  text: z.string().trim().min(1).max(2500),
  lang: z.enum(LANGS),
});

export async function POST(req: Request): Promise<Response> {
  return withUser(req, [LIMITS.ttsUser], async () => {
    const env = process.env;
    const chain = resolveTtsChain(env, providerConfig);
    if (chain.length === 0) return json({ status: "key not set" }, 503);

    const body = await parseJson(req, RequestSchema, 12_000);
    if (!body) return fail(400, "Invalid request.");
    const { text, lang } = body;

    for (const p of chain) {
      let audio: ArrayBuffer | null = null;
      try {
        if (p === "elevenlabs") {
          const key = elevenlabsKey(env);
          if (key) audio = await speakElevenlabs(key, resolveElevenlabsVoice(env), resolveElevenlabsModel(env), text, lang);
        } else {
          const key = sarvamKey(env);
          if (key) audio = await speakSarvam(key, resolveSarvamSpeaker(env, lang), text, lang);
        }
      } catch {
        audio = null;
      }
      if (audio) {
        recordProviderResult(p, true);
        return new Response(audio, {
          status: 200,
          headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600", "X-Voice-Provider": p },
        });
      }
      recordProviderResult(p, false);
      log("warn", "tts_provider_failed", { provider: p });
    }
    return json({ status: "error", reason: "every voice service failed" }, 502);
  });
}
