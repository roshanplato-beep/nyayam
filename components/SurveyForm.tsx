"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SURVEY } from "@/lib/survey";
import { useTracker } from "./Tracker";

export function SurveyForm({ trigger }: { trigger: "third_session" | "button" }) {
  const { track } = useTracker();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => { track({ name: "survey_opened", props: { trigger } }); }, [track, trigger]);

  const missing = SURVEY.filter((q) => !answers[q.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (missing.length) {
      setError(`Please answer question ${SURVEY.findIndex((q) => q.id === missing[0]!.id) + 1}.`);
      document.getElementById(missing[0]!.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/survey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trigger, ...answers }) });
      if (!res.ok) setError((await res.json()).error ?? "Could not submit.");
      else { setDone(true); try { localStorage.setItem("nv_survey_prompted", "1"); } catch {} }
    } catch { setError("Network problem. Please try again."); }
    finally { setBusy(false); }
  }

  if (done) {
    return (
      <Card role="status">
        <CardHeader>
          <CardTitle className="text-xl">Thank you!</CardTitle>
          <CardDescription>Your answers help decide what to build next.</CardDescription>
        </CardHeader>
        <CardContent><Button asChild><Link href="/">Back to asking</Link></Button></CardContent>
      </Card>
    );
  }

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      {SURVEY.map((q, i) => (
        <Card key={q.id} id={q.id} className="gap-3 scroll-mt-20">
          <CardHeader>
            <CardTitle id={`${q.id}-label`} className="font-sans text-base font-semibold">{i + 1}. {q.text}</CardTitle>
          </CardHeader>
          <CardContent>
            <RadioGroup aria-labelledby={`${q.id}-label`} value={answers[q.id] ?? ""} onValueChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} className="gap-2">
              {q.options.map((opt) => {
                const id = `${q.id}-${opt}`;
                return (
                  <Label key={opt} htmlFor={id}
                    className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 text-base font-normal active:bg-muted has-data-[state=checked]:border-primary has-data-[state=checked]:ring-1 has-data-[state=checked]:ring-primary">
                    <RadioGroupItem id={id} value={opt} />{opt}
                  </Label>
                );
              })}
            </RadioGroup>
          </CardContent>
        </Card>
      ))}
      {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? "Submitting…" : `Submit (${SURVEY.length - missing.length}/${SURVEY.length} answered)`}
      </Button>
    </form>
  );
}
