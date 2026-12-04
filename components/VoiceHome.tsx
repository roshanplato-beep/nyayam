"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice, VoiceCircle } from "@/components/voice-ui";
import { detectSpeakingLang } from "@/lib/detectLang";
import { useStableSpeech } from "@/lib/speechApi";
import { fromTag, SPEAKING_LANGS, type Lang } from "@/lib/types";
import { AnswerCard, type AnswerData } from "./AnswerCard";
import { ModeToggle, useMode } from "./ModeToggle";
import { useTracker } from "./Tracker";

type Turn = { who: "user" | "assistant"; text: string };

/** The few lines the voice screen says itself, in each speaking language. */
const UI: Record<"ta" | "hi" | "te" | "en", { tap: string; listening: string; thinking: string; speaking: string; again: string; busy: string }> = {
  en: { tap: "Tap and ask", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking — talk to interrupt", again: "Tap to ask again", busy: "Sorry, I'm a bit busy right now. Please ask me again." },
  ta: { tap: "தட்டி கேளுங்கள்", listening: "கேட்கிறேன்…", thinking: "யோசிக்கிறேன்…", speaking: "பேசுகிறேன் — இடையில் பேசலாம்", again: "மீண்டும் கேட்க தட்டவும்", busy: "மன்னிக்கவும், இப்போது கொஞ்சம் பிஸியாக இருக்கிறேன். மீண்டும் கேளுங்கள்." },
  hi: { tap: "टैप करके पूछिए", listening: "सुन रहा हूँ…", thinking: "सोच रहा हूँ…", speaking: "बोल रहा हूँ — बीच में बोल सकते हैं", again: "फिर पूछने के लिए टैप करें", busy: "माफ़ कीजिए, अभी थोड़ा व्यस्त हूँ। कृपया फिर से पूछिए।" },
  te: { tap: "నొక్కి అడగండి", listening: "వింటున్నాను…", thinking: "ఆలోచిస్తున్నాను…", speaking: "మాట్లాడుతున్నాను — మధ్యలో మాట్లాడవచ్చు", again: "మళ్ళీ అడగడానికి నొక్కండి", busy: "క్షమించండి, ఇప్పుడు కొంచెం బిజీగా ఉన్నాను. దయచేసి మళ్ళీ అడగండి." },
};
const uiFor = (l: Lang | null) => UI[(l && l in UI ? l : "en") as keyof typeof UI];

/**
 * Main screen: one voice circle, the Quick/Explain toggle and the answer card. Hands-free:
 * after one tap Nyayam listens, answers aloud in the language it heard, then listens again;
 * speaking while it talks interrupts it (barge-in). Typing is the backup.
 */
export function VoiceHome() {
  const [mode, setMode] = useMode();
  const { api, status } = useStableSpeech();
  const { sessionId, track } = useTracker();
  const handsFree = status.micState !== "blocked" && status.micState !== "unsupported";

  const [lang, setLang] = useState<Lang | null>(null);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<AnswerData | null>(null);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [waitingForTap, setWaitingForTap] = useState(true);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");

  const opRef = useRef(0);
  const langRef = useRef<Lang | null>(null);
  const historyRef = useRef<Turn[]>([]);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  const sendRef = useRef<(text: string, op: number, inputType: "voice" | "text", reported?: Lang) => Promise<void>>(async () => undefined);

  const newOp = useCallback((): number => {
    api.cancel();
    return ++opRef.current;
  }, [api]);

  const listen = useCallback(async (op: number, attempt = 0): Promise<void> => {
    setWaitingForTap(false);
    setError(null);
    const r = await api.listen(langRef.current ?? "auto");
    if (op !== opRef.current) return;
    if (r.ok && r.text.trim()) {
      await sendRef.current(r.text, op, "voice", r.language);
      return;
    }
    if (r.reason === "blocked" || r.reason === "unsupported") {
      setError("Microphone is off. Allow it in your browser settings, or type your question.");
      setTyping(true);
    } else if (attempt < 1 && handsFreeRef.current && r.reason !== "aborted") {
      await listen(op, attempt + 1); // one more chance before waiting for a tap
      return;
    }
    setWaitingForTap(true);
  }, [api]);

  /** Speak an answer; afterwards listen again (hands-free) unless the person stopped it. */
  const speakAnswer = useCallback(async (a: AnswerData, op: number): Promise<void> => {
    const spoken = fromTag(a.language) ?? langRef.current ?? "en";
    const started = Date.now();
    const r = await api.speak(a.answer, spoken, 1, { bargeIn: handsFreeRef.current });
    const seconds = Math.round(((Date.now() - started) / 1000) * 10) / 10;
    if (a.answer_id) {
      track({ name: "answer_listen", answer_id: a.answer_id, value: Math.min(seconds, 3600), props: { completed: r.spoken === true } });
      if (r.reason === "barge-in") track({ name: "answer_skip", answer_id: a.answer_id, props: { reason: "barge_in" } });
    }
    if (op !== opRef.current || r.reason === "interrupted") return;
    if (r.reason === "barge-in" || handsFreeRef.current) await listen(op);
    else setWaitingForTap(true);
  }, [api, listen, track]);

  const send = useCallback(async (said: string, op: number, inputType: "voice" | "text", reported?: Lang): Promise<void> => {
    const detected = detectSpeakingLang(said, reported) ?? langRef.current;
    if (detected) {
      langRef.current = detected;
      setLang(detected);
    }
    setHeard(said.trim());
    setAnswer(null);
    setError(null);
    setAsking(true);
    let data: (AnswerData & { error?: string }) | null = null;
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: said.trim().slice(0, 500),
          mode: modeRef.current,
          input_type: inputType,
          ...(detected ? { language: detected } : {}),
          ...(sessionRef.current ? { session_id: sessionRef.current } : {}),
          history: historyRef.current.slice(-6),
        }),
      });
      data = await res.json().catch(() => ({ error: "Network problem. Please try again." }));
      if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Please try again.");
    } catch (err) {
      setAsking(false);
      if (op !== opRef.current) return;
      setError(err instanceof Error ? err.message : "Network problem. Please try again.");
      // Say so in the person's language and keep the conversation going.
      if (handsFreeRef.current) {
        const l = langRef.current ?? "en";
        const r = await api.speak(uiFor(l).busy, l, 1, { bargeIn: true });
        if (op === opRef.current && r.reason !== "interrupted") await listen(op);
        return;
      }
      setWaitingForTap(true);
      return;
    }
    setAsking(false);
    if (op !== opRef.current || !data) return;
    const a: AnswerData = { ...data, transcript: said.trim() };
    historyRef.current = [...historyRef.current, { who: "user" as const, text: said.trim() }, { who: "assistant" as const, text: a.answer }].slice(-6);
    setAnswer(a);
    await speakAnswer(a, op);
  }, [api, listen, speakAnswer]);
  sendRef.current = send;

  useEffect(() => () => {
    opRef.current++;
    api.cancel();
  }, [api]);

  const speaking = status.state === "speaking";
  const circleState = asking ? "thinking" : status.state;
  const t = uiFor(lang);

  function onCircle() {
    if (circleState !== "idle") {
      // Listening, thinking or speaking: stop and wait for a tap.
      if (speaking && answer?.answer_id) track({ name: "answer_skip", answer_id: answer.answer_id, props: { reason: "stop" } });
      newOp();
      setAsking(false);
      setWaitingForTap(true);
      return;
    }
    navigator.vibrate?.(10);
    void listen(newOp());
  }

  function onType(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q || asking) return;
    setText("");
    void send(q, newOp(), "text");
  }

  const label = circleState === "listening" ? t.listening : circleState === "thinking" ? t.thinking : speaking ? t.speaking : answer ? t.again : t.tap;

  return (
    <div className="space-y-4">
      <div className="flex justify-center">
        <ModeToggle mode={mode} onChange={setMode} />
      </div>

      <div className="grid justify-items-center gap-4 pt-4 pb-2">
        <VoiceCircle size={184} state={circleState} label={label} onClick={onCircle} testId="talk" />
        {/* Before a language is known the prompt is in all four; afterwards only in the person's. */}
        <p className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-center text-lg font-semibold" aria-live="polite">
          {lang || circleState !== "idle"
            ? <span lang={lang ?? "en"}>{label}</span>
            : SPEAKING_LANGS.map((l, i) => (
                <span key={l} lang={l} className={i > 0 ? "before:mr-3 before:text-muted-foreground before:content-['·']" : ""}>{UI[l].tap}</span>
              ))}
        </p>
        {waitingForTap && answer && handsFree && <p className="text-sm text-muted-foreground">Hands-free: after each answer I listen again by myself.</p>}
        {error && <Notice tone="warn">{error}</Notice>}
        {!typing && (
          <Button variant="ghost" size="sm" onClick={() => setTyping(true)}><KeyboardIcon /> Type instead</Button>
        )}
      </div>

      {typing && (
        <form onSubmit={onType} className="flex gap-2">
          <label htmlFor="q" className="sr-only">Type your question</label>
          <Input id="q" value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
            placeholder="e.g. New section for anticipatory bail?" autoComplete="off" enterKeyHint="send" />
          <Button type="submit" size="icon" aria-label="Ask" disabled={asking || !text.trim()}><SendIcon /></Button>
        </form>
      )}

      {asking && heard && <p className="text-center text-muted-foreground italic">“{heard}”</p>}

      {answer && (
        <AnswerCard
          data={answer}
          voice={{
            speaking,
            onStop: () => {
              if (answer.answer_id) track({ name: "answer_skip", answer_id: answer.answer_id, props: { reason: "stop" } });
              newOp();
              setWaitingForTap(true);
            },
            onReplay: () => {
              if (answer.answer_id) track({ name: "answer_replay", answer_id: answer.answer_id });
              void speakAnswer(answer, newOp());
            },
          }}
        />
      )}
    </div>
  );
}
