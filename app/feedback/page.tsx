import { SurveyForm } from "@/components/SurveyForm";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Feedback — Nyaya Voice" };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ trigger?: string }> }) {
  await requireProfile();
  const { trigger } = await searchParams;
  return (
    <div className="container stack">
      <div>
        <h1>Give feedback</h1>
        <p className="muted">10 quick questions. Takes about a minute.</p>
      </div>
      <SurveyForm trigger={trigger === "third_session" ? "third_session" : "button"} />
    </div>
  );
}
