"use client";

import { useCallback, useEffect, useState } from "react";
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

export function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Answer style">
      <button type="button" aria-pressed={mode === "quick"} onClick={() => onChange("quick")}>Quick answer</button>
      <button type="button" aria-pressed={mode === "explain"} onClick={() => onChange("explain")}>Explain</button>
    </div>
  );
}
