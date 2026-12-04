import { capture, fail, json, parseJson, withUser } from "@/lib/api";
import { LIMITS } from "@/lib/security";
import { SurveyInput } from "@/lib/validation";

export async function POST(req: Request) {
  return withUser(req, [LIMITS.writeUser], async ({ user, supabase }) => {
    const body = await parseJson(req, SurveyInput, 3000);
    if (!body) return fail(400, "Please answer all 10 questions.");
    const { error } = await supabase.from("survey_responses").insert({ user_id: user.id, ...body });
    if (error) return fail(400, "Could not save your answers.");
    capture(user.id, "survey_submitted", { trigger: body.trigger, q8_pay: body.q8, q9_payer: body.q9 });
    return json({ ok: true });
  });
}
