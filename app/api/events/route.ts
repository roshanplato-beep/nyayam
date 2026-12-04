import { capture, fail, json, parseJson, withUser } from "@/lib/api";
import { LIMITS } from "@/lib/security";
import { EventsBatch } from "@/lib/validation";

// Client-side usage events (listening time, replays, skips, feature opens), batched.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.writeUser], async ({ user, supabase }) => {
    const body = await parseJson(req, EventsBatch, 8000);
    if (!body) return fail(400, "Invalid events.");

    const rows = body.events.map((e) => ({
      user_id: user.id,
      session_id: body.session_id ?? null,
      name: e.name,
      feature: e.feature ?? null,
      answer_id: e.answer_id ?? null,
      value: e.value ?? null,
      props: e.props ?? {},
    }));
    const { error } = await supabase.from("events").insert(rows);
    if (error) return fail(400, "Could not record events.");

    for (const e of body.events) capture(user.id, e.name, { feature: e.feature, value: e.value, ...e.props });
    return json({ ok: true });
  });
}
