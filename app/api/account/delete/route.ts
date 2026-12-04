import { fail, json, withUser } from "@/lib/api";
import { audit, LIMITS } from "@/lib/security";
import { supabaseAdmin } from "@/lib/supabase";

// DPDP right to erasure: deletes the auth user; every study table cascades on delete.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.writeUser], async ({ user, supabase, ip }) => {
    await audit("account_deleted", { userId: user.id, ip });
    const { error } = await supabaseAdmin().auth.admin.deleteUser(user.id);
    if (error) return fail(500, "Could not delete your data. Please contact the study team.");
    await supabase.auth.signOut();
    return json({ ok: true });
  });
}
