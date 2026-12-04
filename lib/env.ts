// Server-only configuration. Values are read lazily so `next build` works without secrets,
// and nothing here uses the NEXT_PUBLIC_ prefix, so it is never inlined into client bundles.
if (typeof window !== "undefined") {
  throw new Error("lib/env.ts must not be imported in client code");
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const env = {
  get APP_URL() { return optional("APP_URL", "http://localhost:3000").replace(/\/$/, ""); },
  get SUPABASE_URL() { return required("SUPABASE_URL"); },
  get SUPABASE_ANON_KEY() { return required("SUPABASE_ANON_KEY"); },
  get SUPABASE_SERVICE_ROLE_KEY() { return required("SUPABASE_SERVICE_ROLE_KEY"); },
  get GEMINI_API_KEY() { return required("GEMINI_API_KEY"); },
  /** Optional second Gemini key (its own free-tier quota), tried when every model on the main key is busy. */
  get GEMINI_BACKUP_API_KEY() { return process.env.GEMINI_BACKUP_API_KEY || ""; },
  get GEMINI_MODEL() { return optional("GEMINI_MODEL", "gemini-3.5-flash-lite"); },
  get GEMINI_EMBED_MODEL() { return optional("GEMINI_EMBED_MODEL", "gemini-embedding-001"); },
  get RAG_MIN_SIMILARITY() { return Number(optional("RAG_MIN_SIMILARITY", "0.55")); },
  get SARVAM_API_KEY() { return required("SARVAM_API_KEY"); },
  get SARVAM_STT_MODEL() { return optional("SARVAM_STT_MODEL", "saaras:v4"); },
  get SARVAM_TTS_MODEL() { return optional("SARVAM_TTS_MODEL", "bulbul:v3"); },
  get SARVAM_TTS_SPEAKER() { return optional("SARVAM_TTS_SPEAKER", "kavitha"); },
  get POSTHOG_KEY() { return process.env.POSTHOG_KEY || ""; },
  get POSTHOG_HOST() { return optional("POSTHOG_HOST", "https://us.i.posthog.com").replace(/\/$/, ""); },
  get LOG_SALT() { return optional("LOG_SALT", "dev-only-salt-change-me"); },
  get SESSION_MAX_HOURS() { return Number(optional("SESSION_MAX_HOURS", "2160")); },
  get isProd() { return process.env.NODE_ENV === "production"; },
};
