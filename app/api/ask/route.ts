import { fail, parseJson, withUser } from "@/lib/api";
import { runAsk } from "@/lib/answer";
import { detectScript } from "@/lib/i18n";
import { LIMITS } from "@/lib/security";
import { SPEECH_TAGS } from "@/lib/types";
import { AskInput } from "@/lib/validation";

export const maxDuration = 60;

// A question, typed or spoken (the client transcribes speech through /api/stt first).
// Language: the one the speech service detected, else the script of the text; Latin text
// (English or Tanglish) is left for the model to classify so romanised Tamil gets a Tamil reply.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.askUser], async ({ user, supabase }) => {
    const body = await parseJson(req, AskInput, 12_000);
    if (!body) return fail(400, "Please ask a question (up to 500 characters).");
    const script = detectScript(body.question);
    const language = body.language ? SPEECH_TAGS[body.language] : script === "en-IN" ? null : script;
    return runAsk({
      supabase, user, question: body.question, mode: body.mode, language,
      inputType: body.input_type, sessionId: body.session_id, history: body.history,
    });
  });
}
