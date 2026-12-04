"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpenIcon, RotateCcwIcon, ShieldCheckIcon, SquareIcon, ThumbsDownIcon, ThumbsUpIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { GENERAL_LABEL } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type Citation = { id: string; title: string; source_ref: string };
export type AnswerData = {
  answer_id: string | null;
  answer: string;
  citations: Citation[];
  not_sure: boolean;
  kind?: "dataset" | "general" | "chat" | "unknown";
  language?: string;
  transcript?: string;
  question?: string;
};

/**
 * One answer: the text, where it came from, its sources and thumbs up/down. Speaking is done by
 * the conversation; when `voice` is given the card shows Stop / Replay for it.
 */
export function AnswerCard({ data, voice, children }: {
  data: AnswerData;
  voice?: { speaking: boolean; onStop: () => void; onReplay: () => void };
  children?: React.ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const answerId = data.answer_id;

  // On a phone the answer appears below the voice circle; bring it into view so it isn't missed.
  useEffect(() => {
    setRating(null);
    const el = cardRef.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.55) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [answerId]);

  async function rate(value: 1 | -1) {
    if (!answerId) return;
    setRating(value);
    await fetch("/api/rate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer_id: answerId, rating: value }) }).catch(() => {});
  }

  const heard = data.transcript ?? data.question;

  return (
    <Card ref={cardRef} aria-live="polite" aria-label="Answer" className="scroll-mt-20 gap-4">
      <CardContent className="space-y-3">
        {heard && <p className="text-muted-foreground italic">“{heard}”</p>}
        {data.kind === "dataset" && data.citations.length > 0 && (
          <Badge className="gap-1 bg-accent text-accent-foreground"><ShieldCheckIcon className="size-3.5" /> From verified sources</Badge>
        )}
        {data.kind === "general" && (
          <p className="flex items-start gap-2 rounded-xl bg-warning px-3 py-2 text-sm font-semibold text-warning-foreground" lang={data.language?.slice(0, 2)}>
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {GENERAL_LABEL[data.language ?? "en-IN"] ?? GENERAL_LABEL["en-IN"]}
          </p>
        )}
        {data.not_sure && (
          <Badge className="gap-1 bg-warning text-warning-foreground"><TriangleAlertIcon className="size-3.5" /> Not sure</Badge>
        )}
        <p className="text-[1.05rem] leading-relaxed whitespace-pre-line" lang={data.language?.slice(0, 2)}>{data.answer}</p>
        {children}

        {data.citations.length > 0 && (
          <div className="space-y-2 pt-1">
            <h3 className="font-sans text-sm font-semibold text-muted-foreground">Sources</h3>
            <ul className="grid gap-2">
              {data.citations.map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
                  <BookOpenIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <strong>{c.source_ref}</strong>
                    {c.title && c.title !== c.source_ref && <span className="text-muted-foreground"> — {c.title}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>

      {answerId && (
        <CardFooter className="flex-wrap gap-2 border-t pt-4">
          {voice && (voice.speaking ? (
            <Button variant="outline" onClick={voice.onStop}><SquareIcon /> Stop</Button>
          ) : (
            <Button variant="outline" onClick={voice.onReplay}><RotateCcwIcon /> Replay</Button>
          ))}
          <div className="ml-auto flex gap-2" role="group" aria-label="Was this helpful?">
            <Button variant="outline" size="icon" aria-label="Helpful" aria-pressed={rating === 1} onClick={() => rate(1)}
              className={cn(rating === 1 && "border-success text-success")}><ThumbsUpIcon /></Button>
            <Button variant="outline" size="icon" aria-label="Not helpful" aria-pressed={rating === -1} onClick={() => rate(-1)}
              className={cn(rating === -1 && "border-destructive text-destructive")}><ThumbsDownIcon /></Button>
          </div>
          {rating !== null && <p role="status" className="w-full text-sm text-muted-foreground">Thanks — noted.</p>}
        </CardFooter>
      )}
    </Card>
  );
}
