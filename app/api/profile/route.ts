import { capture, fail, json, parseJson, withUser } from "@/lib/api";
import { LIMITS } from "@/lib/security";
import { ProfileInput } from "@/lib/validation";

export async function POST(req: Request) {
  return withUser(req, [LIMITS.writeUser], async ({ user, supabase }) => {
    const body = await parseJson(req, ProfileInput, 2000);
    if (!body) return fail(400, "Please fill in every required field and accept the study notice.");

    const { error } = await supabase.from("profiles").upsert({
      id: user.id,
      full_name: body.full_name,
      phone: body.phone ?? null,
      role: body.role,
      institution: body.institution,
      city: body.city,
      consent_at: new Date().toISOString(),
    });
    if (error) return fail(400, "Could not save your profile. Please check the fields.");

    capture(user.id, "profile_completed", { role: body.role });
    return json({ ok: true });
  });
}
