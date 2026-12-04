import { redirect } from "next/navigation";
import { InfoIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeading } from "@/components/PageHeading";
import { getViewer } from "@/lib/viewer";
import { ProfileForm } from "./ProfileForm";

export const metadata = { title: "Welcome — Nyaya Voice" };

export default async function OnboardingPage() {
  const viewer = await getViewer();
  if (viewer?.profile) redirect("/");
  return (
    <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-4">
      <PageHeading title="Welcome">
        Voice answers on criminal and civil procedure for Tamil Nadu courts — in Tamil, Telugu, Hindi or English. No sign-in needed; tell us a little about you to start.
      </PageHeading>
      <Alert role="note">
        <InfoIcon />
        <AlertTitle>Study notice</AlertTitle>
        <AlertDescription>This is a prototype for a study. Your usage is tracked to improve the product.</AlertDescription>
      </Alert>
      {viewer ? (
        <ProfileForm />
      ) : (
        <p role="alert" className="font-semibold text-destructive">
          Couldn&apos;t start a session. Please reload the page. (If this keeps happening, anonymous sign-ins may be turned off in Supabase.)
        </p>
      )}
    </div>
  );
}
