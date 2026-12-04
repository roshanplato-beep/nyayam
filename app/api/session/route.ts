import { capture, fail, json, parseJson, withUser } from "@/lib/api";
import { LIMITS } from "@/lib/security";
import { SessionInput } from "@/lib/validation";

// Usage sessions: "start" opens one (client starts a new one after 30 min of inactivity);
// "heartbeat" adds visible/active time to the session and to the current feature.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.writeUser], async ({ user, supabase }) => {
    const body = await parseJson(req, SessionInput, 1000);
    if (!body) return fail(400, "Invalid session request.");

    if (body.action === "start") {
      const { data, error } = await supabase.rpc("start_session");
      if (error) return fail(500, "Could not start session.");
      capture(user.id, "session_started", { session_count: (data as { session_count: number }).session_count });
      return json(data);
    }

    const { error } = await supabase.rpc("session_heartbeat", { p_session: body.session_id, p_seconds: body.seconds });
    if (error) return fail(400, "Could not record activity.");
    if (body.seconds > 0) {
      await supabase.from("events").insert({
        user_id: user.id, session_id: body.session_id, name: "feature_time", feature: body.feature, value: body.seconds,
      });
    }
    return json({ ok: true });
  });
}
