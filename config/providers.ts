/**
 * The ONE place that chooses Nyayam's speech and language-model providers.
 *
 * Edit `providerConfig` to force a provider. Everything else here is a pure
 * helper that takes an env object, so it can be tested without touching
 * `process.env`. Keys are only ever read on the server; nothing in this file
 * returns a key value.
 */

export type SttSetting = "auto" | "wispr" | "browser";
export type TtsSetting = "auto" | "elevenlabs" | "browser";
export type LlmSetting = "auto" | "anthropic" | "gemini" | "openai" | "none";

export interface ProviderConfig {
  readonly stt: SttSetting;
  readonly tts: TtsSetting;
  readonly llm: LlmSetting;
}

export const providerConfig = {
  stt: "auto", // "auto" | "wispr" | "browser"
  tts: "auto", // "auto" (ElevenLabs when its key is set, else browser) | "elevenlabs" | "browser"
  llm: "auto", // "auto" (Anthropic, then Gemini, then OpenAI) | "anthropic" | "gemini" | "openai" | "none"
} as const satisfies ProviderConfig;

/** Default Anthropic model; override with ANTHROPIC_MODEL. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";
/**
 * Default OpenAI model; override with OPENAI_MODEL. Listed on
 * https://developers.openai.com/api/docs/models/gpt-6-luna (Chat Completions
 * supported), checked 2026-11-30.
 */
export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";
/**
 * ElevenLabs text-to-speech defaults; override with ELEVENLABS_MODEL / ELEVENLABS_VOICE_ID.
 * eleven_v4 lists Hindi, Tamil, Telugu, Kannada, Malayalam and English
 * (https://elevenlabs.io/docs/overview/models, read 2026-11-30). The voice id is the one used
 * in ElevenLabs' own API reference examples; pick any voice from your ElevenLabs library.
 */
export const DEFAULT_ELEVENLABS_MODEL = "eleven_v4";
export const DEFAULT_ELEVENLABS_VOICE = "JBFqnCBsd6RMkjVDRZzb";
/**
 * Gemini model for listening and for one-field understanding; override with GEMINI_MODEL.
 * The model named in Google's audio-understanding docs (read 2026-11-30).
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
/**
 * Backups when a Gemini model is busy (503) or rate-limited (429). All three were listed by the
 * models endpoint for a real key on 2026-11-30.
 */
// Timed with a real key on 2026-11-30: the "lite" models answered in 0.7-1.7 s while
// gemini-3.5-flash, gemini-flash-latest and gemini-4-hydrogen were busy or took over 15 s.
export const GEMINI_BACKUP_MODELS = ["gemini-flash-lite-latest", "gemini-3.1-flash-lite"] as const;
/**
 * Sarvam Bulbul v3 voice for each language, from Sarvam's recommended speakers per language
 * (https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/bulbul-v3-best-practices).
 * Override every language with SARVAM_SPEAKER.
 */
export const DEFAULT_SARVAM_SPEAKERS = {
  ta: "ishita",
  hi: "priya",
  te: "priya",
  kn: "ishita",
  ml: "pooja",
  en: "ishita",
} as const;
/**
 * Listening services, tried in this order; change with STT_ORDER (comma-separated).
 * Sarvam comes before Gemini: in a real test (2026-11-30) Sarvam answered in 0.7 s while Gemini
 * models were busy (503) or took 7 to 77 s.
 */
export const DEFAULT_STT_ORDER = ["wispr", "sarvam", "gemini"] as const;
/** Voices, tried in this order. */
export const TTS_ORDER = ["elevenlabs", "sarvam"] as const;

export type Env = Readonly<Record<string, string | undefined>>;

export type RemoteStt = (typeof DEFAULT_STT_ORDER)[number];
export type RemoteTts = (typeof TTS_ORDER)[number];
export type SttProvider = RemoteStt | "browser";
export type LlmProvider = "anthropic" | "gemini" | "openai" | "none";
export type TtsProvider = RemoteTts | "browser";

export type ProviderStatus =
  | "connected"
  | "key set, not yet checked"
  | "last request failed"
  | "key not set"
  | "using browser speech"
  | "disabled";

export interface ProvidersResponse {
  stt: { provider: SttProvider; status: ProviderStatus };
  llm: { provider: LlmProvider; status: ProviderStatus };
  tts: { provider: TtsProvider; status: ProviderStatus };
  /** Every service with a key, in the order it is tried (first is used, the rest are backups). */
  chains: { stt: RemoteStt[]; tts: RemoteTts[] };
}

/** A key counts as set only when it has non-blank content. */
export function hasKey(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function wisprKey(env: Env): string | null {
  const v = env.WISPR_API_KEY;
  return hasKey(v) ? v.trim() : null;
}

export function elevenlabsKey(env: Env): string | null {
  const v = env.ELEVENLABS_API_KEY;
  return hasKey(v) ? v.trim() : null;
}

export function geminiKey(env: Env): string | null {
  const v = env.GEMINI_API_KEY;
  return hasKey(v) ? v.trim() : null;
}

export function sarvamKey(env: Env): string | null {
  const v = env.SARVAM_API_KEY;
  return hasKey(v) ? v.trim() : null;
}

export function resolveGeminiModel(env: Env): string {
  const v = env.GEMINI_MODEL;
  return hasKey(v) ? v.trim() : DEFAULT_GEMINI_MODEL;
}

/** The chosen Gemini model, then the backups, without repeats. */
export function resolveGeminiModels(env: Env): string[] {
  return [...new Set([resolveGeminiModel(env), ...GEMINI_BACKUP_MODELS])];
}

export function resolveSarvamSpeaker(env: Env, lang: keyof typeof DEFAULT_SARVAM_SPEAKERS): string {
  const v = env.SARVAM_SPEAKER;
  return hasKey(v) ? v.trim() : DEFAULT_SARVAM_SPEAKERS[lang];
}

/** The key for one listening service, or null. */
export function sttKeyFor(env: Env, p: RemoteStt): string | null {
  return p === "wispr" ? wisprKey(env) : p === "gemini" ? geminiKey(env) : sarvamKey(env);
}

/** Listening services that have a key, in the order they are tried. */
export function resolveSttChain(env: Env, config: ProviderConfig = providerConfig): RemoteStt[] {
  if (config.stt === "browser") return [];
  const raw = env.STT_ORDER;
  const wanted = hasKey(raw) ? raw.split(",").map((x) => x.trim().toLowerCase()) : [...DEFAULT_STT_ORDER];
  const order = wanted.filter((x): x is RemoteStt => (DEFAULT_STT_ORDER as readonly string[]).includes(x));
  return [...new Set(order)].filter((p) => sttKeyFor(env, p) !== null);
}

/** Voices that have a key, in the order they are tried. */
export function resolveTtsChain(env: Env, config: ProviderConfig = providerConfig): RemoteTts[] {
  if (config.tts === "browser") return [];
  return TTS_ORDER.filter((p) => (p === "elevenlabs" ? elevenlabsKey(env) : sarvamKey(env)) !== null);
}

/** The first voice with a key; otherwise the browser's voices. */
export function resolveTts(env: Env, config: ProviderConfig = providerConfig): TtsProvider {
  return resolveTtsChain(env, config)[0] ?? "browser";
}

export function resolveElevenlabsModel(env: Env): string {
  const v = env.ELEVENLABS_MODEL;
  return hasKey(v) ? v.trim() : DEFAULT_ELEVENLABS_MODEL;
}

export function resolveElevenlabsVoice(env: Env): string {
  const v = env.ELEVENLABS_VOICE_ID;
  return hasKey(v) ? v.trim() : DEFAULT_ELEVENLABS_VOICE;
}

export function anthropicKey(env: Env): string | null {
  const v = env.ANTHROPIC_API_KEY;
  return hasKey(v) ? v.trim() : null;
}

export function openaiKey(env: Env): string | null {
  const v = env.OPENAI_API_KEY;
  return hasKey(v) ? v.trim() : null;
}

/** Speech-to-text provider. Wispr only when its key is set; otherwise browser speech. */
export function resolveStt(env: Env, config: ProviderConfig = providerConfig): SttProvider {
  return resolveSttChain(env, config)[0] ?? "browser";
}

/** Language model. In "auto": Anthropic, then Gemini, then OpenAI, by which keys are set. */
export function resolveLlm(env: Env, config: ProviderConfig = providerConfig): LlmProvider {
  switch (config.llm) {
    case "none":
      return "none";
    case "anthropic":
      return anthropicKey(env) !== null ? "anthropic" : "none";
    case "openai":
      return openaiKey(env) !== null ? "openai" : "none";
    case "gemini":
      return geminiKey(env) !== null ? "gemini" : "none";
    case "auto":
      if (anthropicKey(env) !== null) return "anthropic";
      if (geminiKey(env) !== null) return "gemini";
      if (openaiKey(env) !== null) return "openai";
      return "none";
  }
}

export function resolveAnthropicModel(env: Env): string {
  const v = env.ANTHROPIC_MODEL;
  return hasKey(v) ? v.trim() : DEFAULT_ANTHROPIC_MODEL;
}

export function resolveOpenAIModel(env: Env): string {
  const v = env.OPENAI_MODEL;
  return hasKey(v) ? v.trim() : DEFAULT_OPENAI_MODEL;
}

/* ------------------------------------------------------------------ */
/* Health: "connected" only after a real request succeeded.            */
/* ------------------------------------------------------------------ */

type RemoteProvider = "wispr" | "anthropic" | "openai" | "elevenlabs" | "gemini" | "sarvam";

/**
 * Outcome of the most recent real call to each provider, per server process.
 * Kept in memory only: a restart (or a new serverless instance) starts again
 * at "key set, not yet checked".
 */
const lastResult = new Map<RemoteProvider, boolean>();

export function recordProviderResult(provider: RemoteProvider, ok: boolean): void {
  lastResult.set(provider, ok);
}

export function resetProviderHealth(): void {
  lastResult.clear();
}

function remoteStatus(provider: RemoteProvider): ProviderStatus {
  const ok = lastResult.get(provider);
  if (ok === undefined) return "key set, not yet checked";
  return ok ? "connected" : "last request failed";
}

/** What the settings screen shows. Never includes key values. */
export function providersStatus(env: Env, config: ProviderConfig = providerConfig): ProvidersResponse {
  const stt = resolveStt(env, config);
  const llm = resolveLlm(env, config);
  const tts = resolveTts(env, config);
  return {
    stt: stt === "browser" ? { provider: "browser", status: "using browser speech" } : { provider: stt, status: remoteStatus(stt) },
    llm:
      llm === "none"
        ? { provider: "none", status: config.llm === "none" ? "disabled" : "key not set" }
        : { provider: llm, status: remoteStatus(llm) },
    tts: tts === "browser" ? { provider: "browser", status: "using browser speech" } : { provider: tts, status: remoteStatus(tts) },
    chains: { stt: resolveSttChain(env, config), tts: resolveTtsChain(env, config) },
  };
}
