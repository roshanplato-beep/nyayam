import { z } from "zod";
import { SURVEY } from "./survey";

// Every API body is parsed with one of these schemas before it is used.
// Database access goes through supabase-js / RPC calls, which send parameterised queries.

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const noControl = (s: string) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s);

export const Mode = z.enum(["quick", "explain"]);
export const Feature = z.enum(["voice_qa", "section_mapper", "filing_next", "fee_helper"]);

export const ProfileInput = z.object({
  full_name: trimmed(1, 80).refine(noControl),
  phone: z.string().trim().regex(/^\+?[0-9]{10,13}$/).optional().or(z.literal("").transform(() => undefined)),
  role: z.enum(["law_student", "junior_advocate", "other"]),
  institution: trimmed(1, 120).refine(noControl),
  city: trimmed(1, 60).refine(noControl),
  consent: z.literal(true),
});

export const AskInput = z.object({
  question: trimmed(1, 500).refine(noControl),
  mode: Mode,
  session_id: z.uuid().optional(),
  /** Spoken questions: how it was asked and the language the speech service detected. */
  input_type: z.enum(["voice", "text"]).default("text"),
  language: z.enum(["hi", "ta", "te", "kn", "ml", "en"]).optional(),
  /** The last few turns of the hands-free conversation, for follow-up questions (untrusted data). */
  history: z.array(z.object({ who: z.enum(["user", "assistant"]), text: z.string().max(800).refine(noControl) })).max(6).default([]),
});

export const VoiceFields = z.object({
  mode: Mode,
  purpose: z.enum(["ask", "transcribe"]),
  session_id: z.uuid().optional(),
});

export const TtsInput = z.object({ answer_id: z.uuid() });
export const RateInput = z.object({ answer_id: z.uuid(), rating: z.union([z.literal(1), z.literal(-1)]) });

export const LookupInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("map"), query: trimmed(1, 120).refine(noControl), input_type: z.enum(["voice", "text"]), mode: Mode, session_id: z.uuid().optional() }),
  z.object({ kind: z.literal("stage"), stage_id: z.string().regex(/^[a-z0-9-]{3,40}$/), mode: Mode, session_id: z.uuid().optional() }),
  z.object({ kind: z.literal("fee"), rule_id: z.string().regex(/^[a-z0-9-]{3,40}$/), value: z.number().nonnegative().max(1e12).optional(), mode: Mode, session_id: z.uuid().optional() }),
]);

const propValue = z.union([z.string().max(100), z.number().finite(), z.boolean()]);
export const EventInput = z.object({
  name: z.enum(["answer_listen", "answer_replay", "answer_skip", "feature_open", "survey_opened", "mode_changed"]),
  feature: z.enum(["voice_qa", "section_mapper", "filing_next", "fee_helper", "other"]).optional(),
  answer_id: z.uuid().optional(),
  value: z.number().min(0).max(3600).optional(),
  props: z.record(z.string().regex(/^[a-z_]{1,30}$/), propValue).refine((o) => Object.keys(o).length <= 8).optional(),
});
export const EventsBatch = z.object({ session_id: z.uuid().optional(), events: z.array(EventInput).min(1).max(20) });

export const SessionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("heartbeat"),
    session_id: z.uuid(),
    seconds: z.number().int().min(0).max(120),
    feature: z.enum(["voice_qa", "section_mapper", "filing_next", "fee_helper", "other"]),
  }),
]);

const surveyShape = Object.fromEntries(
  SURVEY.map((q) => [q.id, z.enum(q.options as unknown as [string, ...string[]])]),
) as Record<(typeof SURVEY)[number]["id"], z.ZodEnum<Record<string, string>>>;
export const SurveyInput = z.object({ trigger: z.enum(["third_session", "button"]), ...surveyShape });

export const ExportQuery = z.object({ dataset: z.enum(["users", "answers", "events", "sessions", "surveys"]) });
