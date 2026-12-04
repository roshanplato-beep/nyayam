import { getViewer } from "@/lib/viewer";
import { DeleteData } from "./DeleteData";

export const metadata = { title: "Privacy — Nyaya Voice" };

// Plain-language notice following the basics of India's Digital Personal Data Protection Act, 2023:
// purpose, what is collected, retention, and the right to erasure.
export default async function PrivacyPage() {
  const viewer = await getViewer();
  return (
    <div className="container stack">
      <h1>Privacy &amp; your data</h1>
      <div className="card stack">
        <h2>Why we collect data</h2>
        <p>Nyaya Voice is a prototype for a study with law students and junior advocates. We use your data only to run the app and to learn which features are useful, how accurate answers feel, and what people would pay for.</p>
        <h2>What we store</h2>
        <ul>
          <li>Profile: name, optional phone, role, college or court, and city. There is no sign-in: you are identified by a random ID stored in a secure cookie on this browser.</li>
          <li>Usage: questions you ask (as text), answers, feature used, language detected, mode, time spent, listening time, ratings and survey answers.</li>
          <li>Security logs: hashed IP addresses for admin access and data deletion. No question text.</li>
        </ul>
        <h2>What we don&apos;t store</h2>
        <p>Voice recordings are sent to the speech service and discarded right after transcription. We never save audio.</p>
        <h2>Who processes it</h2>
        <p>Supabase (database), Sarvam AI (speech), Google Gemini (answers) and PostHog (anonymous usage analytics keyed only by a random user ID).</p>
        <h2>How long</h2>
        <p>Until the study ends, after which the data is deleted. You can delete it any time below.</p>
      </div>
      {viewer && <DeleteData />}
      {viewer && <p className="small muted">Your anonymous user ID: <code>{viewer.userId}</code> (the study team needs this to find or delete your data).</p>}
    </div>
  );
}
