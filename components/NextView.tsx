"use client";

import { useState } from "react";
import type { Limitation, Objection, Stage } from "@/lib/legal";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { LoaderIcon } from "./icons";
import { ModeToggle, useMode } from "./ModeToggle";
import { useTracker } from "./Tracker";

type StageOption = { id: string; track: "civil" | "criminal"; label: string };
type Result = AnswerData & { stage: Stage; objections: Objection[]; limitation: Limitation[] };

export function NextView({ stages }: { stages: StageOption[] }) {
  const [mode, setMode] = useMode();
  const { sessionId } = useTracker();
  const [track, setTrack] = useState<"civil" | "criminal">("criminal");
  const [selected, setSelected] = useState<string | null>(null);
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
    <div className="stack">
      <div><h1>What do I file next?</h1><p className="muted">Pick where the case is now. You&apos;ll get next steps, likely registry objections and the limitation deadline.</p></div>
      <ModeToggle mode={mode} onChange={setMode} />
      <div className="segmented" role="group" aria-label="Type of case">
        <button type="button" aria-pressed={track === "criminal"} onClick={() => setTrack("criminal")}>Criminal</button>
        <button type="button" aria-pressed={track === "civil"} onClick={() => setTrack("civil")}>Civil</button>
      </div>
      <fieldset>
        <legend>Case stage</legend>
        <div className="options">
          {stages.filter((s) => s.track === track).map((s) => (
            <label key={s.id} className="option">
              <input type="radio" name="stage" value={s.id} checked={selected === s.id} onChange={() => choose(s.id)} />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {busy && <p className="row" aria-live="polite"><LoaderIcon /> Loading…</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {result && !busy && (
        <AnswerCard data={{ ...result, answer: result.stage.label, question: undefined }}>
          <h3>Next steps</h3>
          <ol>
            {result.stage.next_steps.map((s, i) => (
              <li key={i} style={{ marginBottom: 6 }}>{s.step}{explain && <span className="small muted"> ({s.source_ref})</span>}</li>
            ))}
          </ol>
          {result.limitation.length > 0 && (
            <>
              <h3>Limitation deadline</h3>
              <ul>
                {result.limitation.map((l) => (
                  <li key={l.id} style={{ marginBottom: 6 }}>
                    <strong>{l.period}</strong> — {l.title}
                    {explain && <div className="small muted">Starts: {l.starts_from}. {l.law}.{l.note ? ` ${l.note}` : ""}</div>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {result.objections.length > 0 && (
            <>
              <h3>Likely registry objections</h3>
              <ul>
                {result.objections.map((o) => (
                  <li key={o.id} style={{ marginBottom: 6 }}>
                    {o.title}
                    {explain && <div className="small muted">Fix: {o.fix} ({o.source_ref})</div>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </AnswerCard>
      )}
    </div>
  );
}
