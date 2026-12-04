import { fail, json, withUser } from "@/lib/api";
import { runAsk } from "@/lib/answer";
import { EXTENSION, MAX_AUDIO_BYTES, MIN_AUDIO_BYTES, isAllowedAudioType, sniffAudio } from "@/lib/audio";
import { normaliseLanguage } from "@/lib/i18n";
import { transcribe } from "@/lib/sarvam";
import { LIMITS, log, errorMessage } from "@/lib/security";
import { VoiceFields } from "@/lib/validation";

export const maxDuration = 60;

// Voice question: audio → Sarvam STT (auto language detect) → grounded answer in the same language.
// The recording lives only in this request's memory and is discarded after transcription.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.voiceUser], async ({ user, supabase }) => {
    if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return fail(415, "Send audio as multipart form data.");
    if (Number(req.headers.get("content-length") ?? "0") > MAX_AUDIO_BYTES + 64 * 1024) return fail(413, "Recording is too long. Keep it under 25 seconds.");

    const form = await req.formData();
    const file = form.get("audio");
    const fields = VoiceFields.safeParse({
      mode: form.get("mode"),
      purpose: form.get("purpose"),
      session_id: form.get("session_id") || undefined,
    });
    if (!(file instanceof File) || !fields.success) return fail(400, "Invalid voice request.");
    if (file.size < MIN_AUDIO_BYTES) return fail(400, "I couldn't hear anything. Hold the button a little longer.");
    if (file.size > MAX_AUDIO_BYTES) return fail(413, "Recording is too long. Keep it under 25 seconds.");
    if (!isAllowedAudioType(file.type)) return fail(415, "Only audio recordings are accepted.");

    let bytes: Uint8Array | null = new Uint8Array(await file.arrayBuffer());
    const kind = sniffAudio(bytes);
    if (!kind) return fail(415, "Only audio recordings are accepted.");

    let stt;
    try {
      stt = await transcribe(new Blob([bytes as BlobPart], { type: file.type }), `question.${EXTENSION[kind]}`);
    } catch (err) {
      log("error", "stt_failed", { error: errorMessage(err) });
      return fail(503, "Speech service is busy. Please try again or type your question.");
    } finally {
      bytes = null; // drop the only reference to the recording
    }

    const transcript = stt.transcript.slice(0, 500);
    if (transcript.length < 2) return fail(422, "I couldn't hear that clearly. Please try again closer to the phone.");
    const language = normaliseLanguage(stt.language);

    if (fields.data.purpose === "transcribe") return json({ transcript, language });

    return runAsk({
      supabase, user, question: transcript, mode: fields.data.mode, language,
      inputType: "voice", sessionId: fields.data.session_id, transcript,
    });
  });
}
