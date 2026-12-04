"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTracker } from "./Tracker";

export type Mode = "quick" | "explain";

/** Quick/Explain choice, remembered on this device. */
export function useMode(): [Mode, (m: Mode) => void] {
  const [mode, setModeState] = useState<Mode>("quick");
  const { track } = useTracker();
  useEffect(() => {
    try { if (localStorage.getItem("nv_mode") === "explain") setModeState("explain"); } catch {}
  }, []);
  const setMode = useCallback((m: Mode) => {
    setModeState(m);
    try { localStorage.setItem("nv_mode", m); } catch {}
    track({ name: "mode_changed", props: { mode: m } });
  }, [track]);
  return [mode, setMode];
}

/**
 * Two-option segmented control, shared by every feature screen. Built on shadcn's Button with
 * aria-pressed rather than Radix ToggleGroup, which saves ~12–20 KB of JS on every page.
 */
export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex gap-1 rounded-full bg-muted p-1">
      {options.map((o) => (
        <Button
          key={o.value}
          type="button"
          variant="ghost"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className="min-w-28 rounded-full px-4 font-semibold text-muted-foreground hover:bg-card/60 aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm"
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

export function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <Segmented value={mode} onChange={onChange} label="Answer style"
      options={[{ value: "quick", label: "Quick answer" }, { value: "explain", label: "Explain" }]} />
  );
}
