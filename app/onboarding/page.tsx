import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { ProfileForm } from "./ProfileForm";

export const metadata = { title: "Welcome — Nyaya Voice" };

export default async function OnboardingPage() {
  const viewer = await getViewer();
  if (viewer?.profile) redirect("/");
  return (
    <div className="container stack">
      <div>
        <h1>Welcome</h1>
        <p className="muted">Voice answers on criminal and civil procedure for Tamil Nadu courts — in Tamil, Telugu, Hindi or English. No sign-in needed; tell us a little about you to start.</p>
      </div>
      <div className="notice" role="note">
        <strong>Study notice.</strong> This is a prototype for a study. Your usage is tracked to improve the product.
      </div>
      {viewer ? (
        <ProfileForm />
      ) : (
        <p className="error" role="alert">Couldn&apos;t start a session. Please reload the page. (If this keeps happening, anonymous sign-ins may be turned off in Supabase.)</p>
      )}
    </div>
  );
}
