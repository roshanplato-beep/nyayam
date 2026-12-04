"use client";

import { useState } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { Limitation, Objection, Stage } from "@/lib/legal";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { ModeToggle, Segmented, useMode } from "./ModeToggle";
import { PageHeading } from "./PageHeading";
import { useTracker } from "./Tracker";

type StageOption = { id: string; track: "civil" | "criminal"; label: string };
type Result = AnswerData & { stage: Stage; objections: Objection[]; limitation: Limitation[] };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-lg">{title}</h3>
      {children}
    </section>
  );
}

export function NextView({ stages }: { stages: StageOption[] }) {
  const [mode, setMode] = useMode();
  const { sessionId } = useTracker();
  const [track, setTrack] = useState<"civil" | "criminal">("criminal");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function choose(id: string) {
    setSelected(id); setBusy(true); setError(null);
    try {
      const res = await fetch("/api/lookup", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "stage", stage_id: id, mode, ...(sessionId ? { session_id: sessionId } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Lookup failed.");
      else setResult(data);
    } catch { setError("Network problem. Please try again."); }
    finally { setBusy(false); }
  }

  const explain = mode === "explain";

  return (
    <div className="space-y-4">
      <PageHeading title="What do I file next?">
        Pick where the case is now. You&apos;ll get next steps, likely registry objections and the limitation deadline.
      </PageHeading>
      <ModeToggle mode={mode} onChange={setMode} />
      <Segmented value={track} onChange={setTrack} label="Type of case"
        options={[{ value: "criminal", label: "Criminal" }, { value: "civil", label: "Civil" }]} />

      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold">Case stage</legend>
        <RadioGroup value={selected} onValueChange={choose} className="gap-2">
          {stages.filter((s) => s.track === track).map((s) => (
            <Label key={s.id} htmlFor={s.id}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-base font-normal leading-snug active:bg-muted has-data-[state=checked]:border-primary has-data-[state=checked]:ring-1 has-data-[state=checked]:ring-primary">
              <RadioGroupItem id={s.id} value={s.id} />
              {s.label}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>

      {busy && <p className="flex items-center gap-2" aria-live="polite"><LoaderCircleIcon className="size-5 animate-spin" /> Loading…</p>}
      {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}

      {result && !busy && (
        <AnswerCard data={{ ...result, answer: result.stage.label, question: undefined }}>
          <div className="space-y-4">
            <Section title="Next steps">
              <ol className="list-decimal space-y-1.5 pl-5">
                {result.stage.next_steps.map((s, i) => (
                  <li key={i}>{s.step}{explain && <span className="text-sm text-muted-foreground"> ({s.source_ref})</span>}</li>
                ))}
              </ol>
            </Section>
            {result.limitation.length > 0 && (
              <Section title="Limitation deadline">
                <ul className="space-y-1.5">
                  {result.limitation.map((l) => (
                    <li key={l.id}>
                      <strong>{l.period}</strong> — {l.title}
                      {explain && <div className="text-sm text-muted-foreground">Starts: {l.starts_from}. {l.law}.{l.note ? ` ${l.note}` : ""}</div>}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {result.objections.length > 0 && (
              <Section title="Likely registry objections">
                <ul className="list-disc space-y-1.5 pl-5">
                  {result.objections.map((o) => (
                    <li key={o.id}>
                      {o.title}
                      {explain && <div className="text-sm text-muted-foreground">Fix: {o.fix} ({o.source_ref})</div>}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        </AnswerCard>
      )}
    </div>
  );
}
