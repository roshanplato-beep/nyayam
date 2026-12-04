"use client";

import { useMemo, useState } from "react";
import { formatINR, type FeeRule } from "@/lib/legal";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { LoaderIcon } from "./icons";
import { ModeToggle, useMode } from "./ModeToggle";
import { useTracker } from "./Tracker";

type RuleOption = { id: string; category: "court_fee" | "stamp_duty"; label: string; value_label: string | null; needs_value: boolean };
type Result = AnswerData & {
  rule: FeeRule; value: number;
  result: { main: number; reg: number | null; total: number; mainLabel: string; mainBasis: string; regBasis: string | null };
};

export function FeesView({ rules }: { rules: RuleOption[] }) {
  const [mode, setMode] = useMode();
  const { sessionId } = useTracker();
  const [ruleId, setRuleId] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const rule = useMemo(() => rules.find((r) => r.id === ruleId), [rules, ruleId]);

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    if (!rule) { setError("Choose a case or document type."); return; }
    const numeric = Number(value.replace(/[,\s₹]/g, ""));
    if (rule.needs_value && (!value.trim() || !Number.isFinite(numeric) || numeric < 0)) { setError(`Enter the ${rule.value_label ?? "value"} in rupees.`); return; }
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/lookup", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "fee", rule_id: rule.id, ...(rule.needs_value ? { value: numeric } : {}), mode, ...(sessionId ? { session_id: sessionId } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Calculation failed.");
      else setResult(data);
    } catch { setError("Network problem. Please try again."); }
    finally { setBusy(false); }
  }

  return (
    <div className="stack">
      <div><h1>Court fee / stamp duty</h1><p className="muted">Tamil Nadu estimates with the rule each figure comes from.</p></div>
      <ModeToggle mode={mode} onChange={setMode} />
      <form className="stack" onSubmit={calculate} noValidate>
        <div className="field">
          <label htmlFor="rule">Case or document type</label>
          <select id="rule" className="input" value={ruleId} onChange={(e) => { setRuleId(e.target.value); setResult(null); }}>
            <option value="">Choose…</option>
            <optgroup label="Court fee">
              {rules.filter((r) => r.category === "court_fee").map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </optgroup>
            <optgroup label="Stamp duty & registration">
              {rules.filter((r) => r.category === "stamp_duty").map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </optgroup>
          </select>
        </div>
        {rule?.needs_value && (
          <div className="field">
            <label htmlFor="val">{rule.value_label}</label>
            <input id="val" className="input" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 500000" aria-describedby="val-hint" />
            <span id="val-hint" className="hint">Rupees, numbers only.</span>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? <LoaderIcon /> : "Estimate"}</button>
      </form>

      {result && (
        <AnswerCard data={{ ...result, answer: `Estimated total: ₹${formatINR(result.result.total)}` }}>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr><th scope="row">{result.result.mainLabel}</th><td>₹{formatINR(result.result.main)}{mode === "explain" && <div className="small muted">{result.result.mainBasis}</div>}</td></tr>
                {result.result.reg !== null && (
                  <tr><th scope="row">Registration fee</th><td>₹{formatINR(result.result.reg)}{mode === "explain" && <div className="small muted">{result.result.regBasis}</div>}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {mode === "explain" && result.rule.note && <p className="small" style={{ marginTop: 8 }}>{result.rule.note}</p>}
          <p className="small muted" style={{ marginTop: 8 }}>Estimate only. Check valuation rules and current notifications before filing.</p>
        </AnswerCard>
      )}
    </div>
  );
}
