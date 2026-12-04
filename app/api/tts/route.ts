import { fail, parseJson, withUser } from "@/lib/api";
import { normaliseLanguage } from "@/lib/i18n";
import { synthesize } from "@/lib/sarvam";
import { LIMITS, log, errorMessage } from "@/lib/security";
import { TtsInput } from "@/lib/validation";

export const maxDuration = 60;

// Speaks one of the caller's own stored answers (by id) — never arbitrary text — so the
// TTS quota can't be used as a free general-purpose speech service.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.ttsUser], async ({ supabase }) => {
    const body = await parseJson(req, TtsInput, 500);
    if (!body) return fail(400, "Invalid request.");

    const { data: answer } = await supabase.from("answers").select("answer, language").eq("id", body.answer_id).maybeSingle();
    if (!answer) return fail(404, "Answer not found.");

    try {
      const audio = await synthesize(answer.answer, normaliseLanguage(answer.language));
      return new Response(new Uint8Array(audio), {
        headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600", "content-length": String(audio.length) },
      });
    } catch (err) {
      log("error", "tts_failed", { error: errorMessage(err) });
      return fail(503, "Voice reply is unavailable right now. You can still read the answer.");
    }
  });
}
