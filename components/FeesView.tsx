"use client";

import { useMemo, useState } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { formatINR, type FeeRule } from "@/lib/legal";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { ModeToggle, useMode } from "./ModeToggle";
import { PageHeading } from "./PageHeading";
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

  const group = (category: RuleOption["category"], label: string) => (
    <NativeSelectOptGroup label={label}>
      {rules.filter((r) => r.category === category).map((r) => <NativeSelectOption key={r.id} value={r.id}>{r.label}</NativeSelectOption>)}
    </NativeSelectOptGroup>
  );

  return (
    <div className="space-y-4">
      <PageHeading title="Court fee / stamp duty">Tamil Nadu estimates with the rule each figure comes from.</PageHeading>
      <ModeToggle mode={mode} onChange={setMode} />
      <form className="space-y-4" onSubmit={calculate} noValidate>
        <div className="grid gap-2">
          <Label htmlFor="rule">Case or document type</Label>
          {/* Native picker: 29 options scroll best in the phone's own list UI. */}
          <NativeSelect id="rule" className="w-full" value={ruleId} onChange={(e) => { setRuleId(e.target.value); setResult(null); setError(null); }}>
            <NativeSelectOption value="" disabled>Choose…</NativeSelectOption>
            {group("court_fee", "Court fee")}
            {group("stamp_duty", "Stamp duty & registration")}
          </NativeSelect>
        </div>
        {rule?.needs_value && (
          <div className="grid gap-2">
            <Label htmlFor="val">{rule.value_label}</Label>
            <Input id="val" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 500000" aria-describedby="val-hint" />
            <span id="val-hint" className="text-sm text-muted-foreground">Rupees, numbers only.</span>
          </div>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? <LoaderCircleIcon className="animate-spin" /> : "Estimate"}</Button>
      </form>

      {result && (
        <AnswerCard data={{ ...result, answer: `Estimated total: ₹${formatINR(result.result.total)}` }}>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableBody>
                <TableRow>
                  <TableHead scope="row" className="bg-muted">{result.result.mainLabel}</TableHead>
                  <TableCell className="whitespace-normal">₹{formatINR(result.result.main)}{mode === "explain" && <div className="text-sm text-muted-foreground">{result.result.mainBasis}</div>}</TableCell>
                </TableRow>
                {result.result.reg !== null && (
                  <TableRow>
                    <TableHead scope="row" className="bg-muted">Registration fee</TableHead>
                    <TableCell className="whitespace-normal">₹{formatINR(result.result.reg)}{mode === "explain" && <div className="text-sm text-muted-foreground">{result.result.regBasis}</div>}</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {mode === "explain" && result.rule.note && <p className="text-sm">{result.rule.note}</p>}
          <p className="text-sm text-muted-foreground">Estimate only. Check valuation rules and current notifications before filing.</p>
        </AnswerCard>
      )}
    </div>
  );
}
