import type { SupabaseClient } from "@supabase/supabase-js";
import { dataset, docsById } from "./data";
import { env } from "./env";
import { embedQuery, englishSearchQuery, generateGroundedAnswer, type AnswerKind, type ContextDoc, type Turn } from "./gemini";
import { notSureText } from "./i18n";
import { findMappings, mappingDoc, parseSectionQuery, type LegalDoc } from "./legal";
import { log, errorMessage } from "./security";

export type Citation = { id: string; title: string; source_ref: string };
export type RagResult = {
  answer: string;
  citations: Citation[];
  not_sure: boolean;
  kind: AnswerKind;
  language: string;
};

/**
 * Translate a question to English for searching the (English) dataset with Sarvam's text
 * translation (mayura:v1, auto-detects the language). Measured 2026-12-04 at ~1.2 s and steady,
 * while Gemini's free tier swung from 1 to 13 s. Returns null so the caller can fall back to Gemini.
 */
async function sarvamTranslate(text: string): Promise<string | null> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: { "api-subscription-key": key, "content-type": "application/json" },
      body: JSON.stringify({ input: text.slice(0, 900), source_language_code: "auto", target_language_code: "en-IN", model: "mayura:v1" }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const out = ((await res.json()) as { translated_text?: string }).translated_text?.trim();
    return out ? out.slice(0, 900) : null;
  } catch {
    return null;
  }
}

const ACTS = /\b(BNSS|BNS|BSA|CrPC|IPC)\b/g;

/**
 * Section and mapping sources whose Act AND section number both appear in the answer
 * ("BNSS பிரிவு 482" matches "BNSS s.482 — Anticipatory bail"). Numbers alone are not enough.
 */
function supportingDocs(answer: string, docs: LegalDoc[]): LegalDoc[] {
  const answerActs = new Set(answer.match(ACTS) ?? []);
  if (answerActs.size === 0) return [];
  return docs.filter((d) => {
    if (d.kind !== "section" && d.kind !== "mapping") return false;
    // Pairs like "BNSS s.482" / "CrPC s.438" in the source title.
    return [...d.title.matchAll(/\b(BNSS|BNS|BSA|CrPC|IPC) s\.(\d{1,3}[A-Z]?)/g)].some(([, act, num]) =>
      answerActs.has(act!) && new RegExp(`(^|[^0-9])${num}([^0-9A-Z]|$)`).test(answer));
  }).slice(0, 3);
}

// Anything that looks like a credential must never be sent back to a user.
const LEAK_PATTERN = /(AIza[0-9A-Za-z_-]{20,}|eyJ[0-9A-Za-z_-]{20,}\.|sk_[0-9A-Za-z]{16,}|SUPABASE_|GEMINI_API|SARVAM_API|api-subscription-key)/i;

/**
 * Retrieval-augmented answer, preferring the seeded legal dataset.
 * 1. Exact section lookups (e.g. "CrPC 438") are pulled straight from the mapping table.
 * 2. Semantic search over legal_docs (Gemini embeddings + pgvector).
 * 3. Gemini answers. Cited answers are checked against the documents we sent ("dataset");
 *    anything else is a labelled "general" answer or small talk ("chat"), never with citations.
 *    Refusals, empty replies and anything that looks like a leaked credential become "not sure".
 */
export async function answerFromDataset(opts: {
  supabase: SupabaseClient;
  question: string;
  mode: "quick" | "explain";
  language: string | null; // fixed language (voice / non-Latin script) or null to let the model infer
  history?: Turn[]; // earlier turns of a hands-free conversation (untrusted)
}): Promise<RagResult> {
  const fallbackLang = opts.language ?? "en-IN";
  const notSure = (lang = fallbackLang): RagResult => ({ answer: notSureText(lang), citations: [], not_sure: true, kind: "unknown", language: lang });
  const history = opts.history ?? [];

  // A follow-up ("and the deadline for that?") is searched together with the previous question.
  const lastUser = [...history].reverse().find((t) => t.who === "user")?.text ?? "";
  const query = lastUser ? `${lastUser}\n${opts.question}` : opts.question;

  // Non-English questions are searched in English; the reply language is unchanged. Typed Latin
  // text has no fixed language (it may be Tanglish), so it is normalised too; spoken English is not.
  const timing: Record<string, number> = {};
  let t0 = Date.now();
  const isPlainEnglish = opts.language === "en-IN" && /^[\x00-\x7F]*$/.test(query);
  const searchText = isPlainEnglish ? query : (await sarvamTranslate(query)) ?? (await englishSearchQuery(query));
  timing.translate_ms = Date.now() - t0;
  t0 = Date.now();

  // 1. Deterministic retrieval for explicit section references.
  const exact: LegalDoc[] = findMappings(dataset.mappings, parseSectionQuery(searchText)).map(mappingDoc);

  // 2. Semantic retrieval.
  let semantic: LegalDoc[] = [];
  try {
    // Search with the English translation AND the original words, in parallel: a translation can
    // pick a different legal term ("pre-arrest bail" vs "anticipatory bail"), and the embedding
    // model is multilingual, so the original often matches what the translation misses.
    const texts = [...new Set([searchText, query])];
    const matches = await Promise.all(texts.map(async (text) => {
      const embedding = await embedQuery(text);
      const { data, error } = await opts.supabase.rpc("match_legal_docs", {
        query_embedding: JSON.stringify(embedding),
        match_count: 6,
        min_similarity: env.RAG_MIN_SIMILARITY,
      });
      if (error) throw error;
      return (data ?? []) as { id: string; similarity: number }[];
    }));
    const best = new Map<string, number>();
    for (const row of matches.flat()) best.set(row.id, Math.max(best.get(row.id) ?? 0, row.similarity));
    semantic = [...best].sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([id]) => docsById.get(id)).filter(Boolean) as LegalDoc[];
  } catch (err) {
    // Retrieval is down: still answer, but without dataset sources it can only be "general".
    log("error", "rag_retrieval_failed", { error: errorMessage(err) });
  }

  const seen = new Set<string>();
  const docs = [...exact, ...semantic].filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true))).slice(0, 8);

  // Even with no matching sources the model still answers (general knowledge or small talk),
  // but such answers are labelled as unverified and carry no citations.
  timing.retrieve_ms = Date.now() - t0;
  t0 = Date.now();
  const context: ContextDoc[] = docs.map((d) => ({ id: d.id, title: d.title, text: d.body, source: d.source_ref }));
  const result = await generateGroundedAnswer({ question: opts.question, mode: opts.mode, language: opts.language, docs: context, history });
  timing.generate_ms = Date.now() - t0;
  log("info", "answer_timing", { ...timing, model: result.model ?? "", kind: result.answer_kind, cites_raw: result.citations.length, cites_ok: result.citations.filter((id) => docs.some((d) => d.id === id)).length, docs: docs.length });

  const language = opts.language ?? result.reply_language;
  const answer = result.answer.trim().slice(0, 5000);
  if (!answer || result.answer_kind === "unknown" || LEAK_PATTERN.test(answer)) return notSure(language);

  const allowed = new Map(docs.map((d) => [d.id, d]));
  let citations = Array.from(new Set(result.citations))
    .filter((id) => allowed.has(id))
    .map((id) => { const d = allowed.get(id)!; return { id: d.id, title: d.title, source_ref: d.source_ref }; });

  // Safety net: the model sometimes states a sourced fact (e.g. "BNSS s.482") without citing it.
  // If the answer names the same Act and section as a retrieved source, cite that source.
  if (citations.length === 0 && result.answer_kind !== "chat") {
    citations = supportingDocs(answer, docs).map((d) => ({ id: d.id, title: d.title, source_ref: d.source_ref }));
    if (citations.length > 0) {
      return { answer, citations, not_sure: false, kind: "dataset", language };
    }
  }

  // "Verified" only when at least one citation points at a document we actually retrieved;
  // otherwise it is a general answer and must be shown with the verify label.
  if (result.answer_kind === "dataset" && citations.length > 0) {
    return { answer, citations, not_sure: false, kind: "dataset", language };
  }
  return { answer, citations: [], not_sure: false, kind: result.answer_kind === "chat" ? "chat" : "general", language };
}
