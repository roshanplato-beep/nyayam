"use client";

import Link from "next/link";
import { MessageSquareTextIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

// Usage tracking: sessions (new one after 30 min idle), visible time per feature (heartbeats),
// and a batched event queue. Everything is tied to the signed-in user server-side.

type FeatureName = "voice_qa" | "section_mapper" | "filing_next" | "fee_helper" | "other";
export type TrackEvent = {
  name: "answer_listen" | "answer_replay" | "answer_skip" | "feature_open" | "survey_opened" | "mode_changed";
  feature?: FeatureName; answer_id?: string; value?: number; props?: Record<string, string | number | boolean>;
};

const IDLE_MS = 30 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const STORE_KEY = "nv_session";

export function featureFor(pathname: string): FeatureName {
  if (pathname === "/") return "voice_qa";
  if (pathname.startsWith("/map")) return "section_mapper";
  if (pathname.startsWith("/next")) return "filing_next";
  if (pathname.startsWith("/fees")) return "fee_helper";
  return "other";
}

type Ctx = { sessionId: string | null; track: (e: TrackEvent) => void };
const TrackerContext = createContext<Ctx>({ sessionId: null, track: () => {} });
export const useTracker = () => useContext(TrackerContext);

function post(url: string, body: unknown, keepalive = false) {
  return fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive });
}

export function Tracker({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const feature = featureFor(pathname);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [showSurvey, setShowSurvey] = useState(false);
  const queue = useRef<TrackEvent[]>([]);
  const activeSeconds = useRef(0);
  const lastTick = useRef<number>(Date.now());
  const featureRef = useRef(feature);
  const sessionRef = useRef<string | null>(null);

  // Start or resume a session.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let stored: { id: string; last: number } | null = null;
      try { stored = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "null"); } catch {}
      if (stored && Date.now() - stored.last < IDLE_MS) {
        sessionRef.current = stored.id; setSessionId(stored.id); return;
      }
      const res = await post("/api/session", { action: "start" }).catch(() => null);
      if (!res?.ok || cancelled) return;
      const data = (await res.json()) as { session_id: string; session_count: number; has_survey: boolean };
      sessionRef.current = data.session_id; setSessionId(data.session_id);
      try { sessionStorage.setItem(STORE_KEY, JSON.stringify({ id: data.session_id, last: Date.now() })); } catch {}
      let prompted = false;
      try { prompted = localStorage.getItem("nv_survey_prompted") === "1"; } catch {}
      if (data.session_count >= 3 && !data.has_survey && !prompted) setShowSurvey(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const flush = useCallback((keepalive = false) => {
    const sid = sessionRef.current;
    if (!sid) return;
    const now = Date.now();
    if (document.visibilityState === "visible") activeSeconds.current += (now - lastTick.current) / 1000;
    lastTick.current = now;
    const seconds = Math.min(120, Math.round(activeSeconds.current));
    if (seconds > 0) {
      activeSeconds.current = 0;
      post("/api/session", { action: "heartbeat", session_id: sid, seconds, feature: featureRef.current }, keepalive).catch(() => {});
      try { sessionStorage.setItem(STORE_KEY, JSON.stringify({ id: sid, last: now })); } catch {}
    }
    if (queue.current.length) {
      const events = queue.current.splice(0, 20);
      post("/api/events", { session_id: sid, events }, keepalive).catch(() => {});
    }
  }, []);

  // Feature changes: book time to the previous feature first.
  useEffect(() => {
    if (featureRef.current !== feature) flush();
    featureRef.current = feature;
    queue.current.push({ name: "feature_open", feature });
  }, [feature, flush]);

  useEffect(() => {
    const timer = setInterval(() => flush(), HEARTBEAT_MS);
    const onVis = () => {
      if (document.visibilityState === "hidden") flush(true);
      else lastTick.current = Date.now();
    };
    const onHide = () => flush(true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", onHide); };
  }, [flush]);

  const track = useCallback((e: TrackEvent) => {
    queue.current.push({ feature: featureRef.current, ...e });
    if (queue.current.length >= 10) flush();
  }, [flush]);

  function dismissSurvey() {
    setShowSurvey(false);
    try { localStorage.setItem("nv_survey_prompted", "1"); } catch {}
  }

  return (
    <TrackerContext.Provider value={{ sessionId, track }}>
      {showSurvey && (
        <div className="mx-auto max-w-xl px-4 pt-4" role="status">
          <Alert role="note">
            <MessageSquareTextIcon />
            <AlertTitle>You&apos;ve used Nyaya Voice 3 times</AlertTitle>
            <AlertDescription>
              <p>Could you answer 10 quick questions? It takes about a minute.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild><Link href="/feedback?trigger=third_session" onClick={dismissSurvey}>Give feedback</Link></Button>
                <Button variant="ghost" onClick={dismissSurvey}>Later</Button>
              </div>
            </AlertDescription>
          </Alert>
        </div>
      )}
      {children}
    </TrackerContext.Provider>
  );
}
