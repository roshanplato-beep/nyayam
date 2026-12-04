import { capture, fail, json, parseJson, withUser } from "@/lib/api";
import { LIMITS } from "@/lib/security";
import { RateInput } from "@/lib/validation";

// Thumbs up/down on an answer. RLS + a column grant mean users can only set `rating` on their own rows.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.writeUser], async ({ user, supabase }) => {
    const body = await parseJson(req, RateInput, 500);
    if (!body) return fail(400, "Invalid rating.");
    const { data, error } = await supabase.from("answers").update({ rating: body.rating }).eq("id", body.answer_id).select("id, feature");
    if (error || !data?.length) return fail(404, "Answer not found.");
    capture(user.id, "answer_rated", { rating: body.rating, feature: data[0]!.feature });
    return json({ ok: true });
  });
}
