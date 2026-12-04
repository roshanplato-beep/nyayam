import { Card, CardContent } from "@/components/ui/card";
import { PageHeading } from "@/components/PageHeading";
import { getViewer } from "@/lib/viewer";
import { DeleteData } from "./DeleteData";

export const metadata = { title: "Privacy — Nyayam" };

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg">{title}</h2>
      {children}
    </section>
  );
}

// Plain-language notice following the basics of India's Digital Personal Data Protection Act, 2023:
// purpose, what is collected, retention, and the right to erasure.
export default async function PrivacyPage() {
  const viewer = await getViewer();
  return (
    <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-4">
      <PageHeading title="Privacy & your data" />
      <Card>
        <CardContent className="space-y-5">
          <Block title="Why we collect data">
            <p>Nyayam is a prototype for a study with law students and junior advocates. We use your data only to run the app and to learn which features are useful, how accurate answers feel, and what people would pay for.</p>
          </Block>
          <Block title="What we store">
            <ul className="list-disc space-y-1 pl-5">
              <li>Profile: name, optional phone, role, college or court, and city. There is no sign-in: you are identified by a random ID stored in a secure cookie on this browser.</li>
              <li>Usage: questions you ask (as text), answers, feature used, language detected, mode, time spent, listening time, ratings and survey answers.</li>
              <li>Security logs: hashed IP addresses for admin access and data deletion. No question text.</li>
            </ul>
          </Block>
          <Block title="What we don't store">
            <p>Voice recordings are sent to the speech service and discarded right after transcription. We never save audio.</p>
          </Block>
          <Block title="Who processes it">
            <p>Supabase (database), Sarvam AI and Google Gemini (speech recognition and voice; Wispr Flow and ElevenLabs too when the study turns them on), Google Gemini (answers) and PostHog (anonymous usage analytics keyed only by a random user ID). If none of these can hear you, your phone&apos;s own speech recognition is used.</p>
          </Block>
          <Block title="How long">
            <p>Until the study ends, after which the data is deleted. You can delete it any time below.</p>
          </Block>
        </CardContent>
      </Card>
      {viewer && <DeleteData />}
      {viewer && (
        <p className="text-sm break-all text-muted-foreground">
          Your anonymous user ID: <code className="rounded bg-muted px-1">{viewer.userId}</code> (the study team needs this to find or delete your data).
        </p>
      )}
    </div>
  );
}
