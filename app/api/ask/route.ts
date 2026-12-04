import { fail, parseJson, withUser } from "@/lib/api";
import { runAsk } from "@/lib/answer";
import { detectScript } from "@/lib/i18n";
import { LIMITS } from "@/lib/security";
import { AskInput } from "@/lib/validation";

export const maxDuration = 60;

// Typed question. Language comes from the script; Latin text (English or Tanglish) is left
// for the model to classify so romanised Tamil still gets a Tamil reply.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.askUser], async ({ user, supabase }) => {
    const body = await parseJson(req, AskInput, 4000);
    if (!body) return fail(400, "Please type a question (2–500 characters).");
    const script = detectScript(body.question);
    return runAsk({
      supabase, user, question: body.question, mode: body.mode,
      language: script === "en-IN" ? null : script,
      inputType: "text", sessionId: body.session_id,
    });
  });
}
