import type { SupabaseClient, User } from "@supabase/supabase-js";
import { capture, fail, json } from "./api";
import { answerFromDataset } from "./rag";
import type { Turn } from "./gemini";
import { log, errorMessage } from "./security";

/** Used by /api/ask for typed and spoken questions: answer, store, and respond. */
export async function runAsk(opts: {
  supabase: SupabaseClient;
  user: User;
  question: string;
  mode: "quick" | "explain";
  language: string | null;
  inputType: "voice" | "text";
  sessionId?: string;
  transcript?: string;
  history?: Turn[];
}): Promise<Response> {
  const started = Date.now();
  let result;
  try {
    result = await answerFromDataset({
      supabase: opts.supabase, question: opts.question, mode: opts.mode, language: opts.language, history: opts.history ?? [],
    });
  } catch (err) {
    log("error", "answer_failed", { error: errorMessage(err) });
    return fail(503, "The assistant is busy right now (free quota). Please try again in a minute.");
  }
  const latency = Date.now() - started;

  const { data: row, error } = await opts.supabase
    .from("answers")
    .insert({
      user_id: opts.user.id,
      session_id: opts.sessionId ?? null,
      feature: "voice_qa",
      mode: opts.mode,
      input_type: opts.inputType,
      language: result.language,
      question: opts.question.slice(0, 600),
      answer: result.answer,
      citations: result.citations,
      not_sure: result.not_sure,
      answer_kind: result.kind,
      latency_ms: latency,
    })
    .select("id")
    .single();
  if (error) log("error", "answer_insert_failed", { code: error.code });

  capture(opts.user.id, "question_asked", {
    feature: "voice_qa", mode: opts.mode, input_type: opts.inputType,
    language: result.language, not_sure: result.not_sure, answer_kind: result.kind, latency_ms: latency,
  });

  return json({
    answer_id: row?.id ?? null,
    transcript: opts.transcript,
    answer: result.answer,
    citations: result.citations,
    not_sure: result.not_sure,
    kind: result.kind,
    language: result.language,
  });
}
