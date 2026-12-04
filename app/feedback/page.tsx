import { PageHeading } from "@/components/PageHeading";
import { SurveyForm } from "@/components/SurveyForm";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Feedback — Nyaya Voice" };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ trigger?: string }> }) {
  await requireProfile();
  const { trigger } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-4">
      <PageHeading title="Give feedback">10 quick questions. Takes about a minute.</PageHeading>
      <SurveyForm trigger={trigger === "third_session" ? "third_session" : "button"} />
    </div>
  );
}
