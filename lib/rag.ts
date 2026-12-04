import type { SupabaseClient } from "@supabase/supabase-js";
import { dataset, docsById } from "./data";
import { env } from "./env";
import { embedQuery, englishSearchQuery, generateGroundedAnswer, type ContextDoc } from "./gemini";
import { notSureText } from "./i18n";
import { findMappings, mappingDoc, parseSectionQuery, type LegalDoc } from "./legal";
import { log, errorMessage } from "./security";

export type Citation = { id: string; title: string; source_ref: string };
export type RagResult = {
  answer: string;
  citations: Citation[];
  not_sure: boolean;
  language: string;
};

// Anything that looks like a credential must never be sent back to a user.
const LEAK_PATTERN = /(AIza[0-9A-Za-z_-]{20,}|eyJ[0-9A-Za-z_-]{20,}\.|sk_[0-9A-Za-z]{16,}|SUPABASE_|GEMINI_API|SARVAM_API|api-subscription-key)/i;

/**
 * Retrieval-augmented answer grounded ONLY on the seeded legal dataset.
 * 1. Exact section lookups (e.g. "CrPC 438") are pulled straight from the mapping table.
 * 2. Semantic search over legal_docs (Gemini embeddings + pgvector).
 * 3. Gemini answers from those sources only; citations are checked against what we sent.
 * Anything unsupported becomes "I'm not sure, please verify."
 */
export async function answerFromDataset(opts: {
  supabase: SupabaseClient;
  question: string;
  mode: "quick" | "explain";
  language: string | null; // fixed language (voice / non-Latin script) or null to let the model infer
}): Promise<RagResult> {
  const fallbackLang = opts.language ?? "en-IN";
  const notSure = (lang = fallbackLang): RagResult => ({ answer: notSureText(lang), citations: [], not_sure: true, language: lang });

  // Non-English questions are searched in English; the reply language is unchanged. Typed Latin
  // text has no fixed language (it may be Tanglish), so it is normalised too; spoken English is not.
  const isPlainEnglish = opts.language === "en-IN" && /^[\x00-\x7F]*$/.test(opts.question);
  const searchText = isPlainEnglish ? opts.question : await englishSearchQuery(opts.question);

  // 1. Deterministic retrieval for explicit section references.
  const exact: LegalDoc[] = findMappings(dataset.mappings, parseSectionQuery(searchText)).map(mappingDoc);

  // 2. Semantic retrieval.
  let semantic: LegalDoc[] = [];
  try {
    const embedding = await embedQuery(searchText);
    const { data, error } = await opts.supabase.rpc("match_legal_docs", {
      query_embedding: JSON.stringify(embedding),
      match_count: 6,
      min_similarity: env.RAG_MIN_SIMILARITY,
    });
    if (error) throw error;
    semantic = (data ?? []).map((row: { id: string }) => docsById.get(row.id)).filter(Boolean) as LegalDoc[];
  } catch (err) {
    log("error", "rag_retrieval_failed", { error: errorMessage(err) });
    if (exact.length === 0) throw err;
  }

  const seen = new Set<string>();
  const docs = [...exact, ...semantic].filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true))).slice(0, 8);
  if (docs.length === 0) return notSure();

  const context: ContextDoc[] = docs.map((d) => ({ id: d.id, title: d.title, text: d.body, source: d.source_ref }));
  const result = await generateGroundedAnswer({ question: opts.question, mode: opts.mode, language: opts.language, docs: context });

  const language = opts.language ?? result.reply_language;
  const allowed = new Map(docs.map((d) => [d.id, d]));
  const citations = Array.from(new Set(result.citations))
    .filter((id) => allowed.has(id))
    .map((id) => { const d = allowed.get(id)!; return { id: d.id, title: d.title, source_ref: d.source_ref }; });

  if (result.not_sure || citations.length === 0 || !result.answer.trim() || LEAK_PATTERN.test(result.answer)) {
    return notSure(language);
  }
  return { answer: result.answer.trim().slice(0, 5000), citations, not_sure: false, language };
}
