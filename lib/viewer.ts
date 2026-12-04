import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseServer } from "./supabase";

export type Viewer = {
  userId: string;
  profile: { full_name: string; role: string } | null;
  isAdmin: boolean;
} | null;

/** The signed-in user for this request (deduplicated across layout + page). */
export const getViewer = cache(async (): Promise<Viewer> => {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return null;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase.from("profiles").select("full_name, role").eq("id", user.id).maybeSingle(),
    supabase.rpc("is_admin"),
  ]);
  return { userId: user.id, profile: profile ?? null, isAdmin: isAdmin === true };
});

/** For app pages: needs the (anonymous) session from proxy.ts and a completed study profile. */
export async function requireProfile() {
  const viewer = await getViewer();
  if (!viewer?.profile) redirect("/onboarding");
  return viewer;
}
