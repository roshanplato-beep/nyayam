"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
      document.getElementById(missing[0]!.id)?.focus();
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
      <div className="card" role="status">
        <h2>Thank you!</h2>
        <p>Your answers help decide what to build next.</p>
        <Link className="btn btn-primary" href="/">Back to asking</Link>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {SURVEY.map((q, i) => (
        <fieldset key={q.id} className="card">
          <legend id={q.id} tabIndex={-1}>{i + 1}. {q.text}</legend>
          <div className="options">
            {q.options.map((opt) => (
              <label key={opt} className="option">
                <input type="radio" name={q.id} value={opt} checked={answers[q.id] === opt} onChange={() => setAnswers((a) => ({ ...a, [q.id]: opt }))} />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Submitting…" : `Submit (${SURVEY.length - missing.length}/${SURVEY.length} answered)`}</button>
    </form>
  );
}
