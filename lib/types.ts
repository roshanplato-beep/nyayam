/** Language types shared by the voice engine. */

export const LANGS = ["hi", "ta", "te", "kn", "ml", "en"] as const;
export type Lang = (typeof LANGS)[number];

/** Languages a person can speak to Nyayam. Detected from what they say; there is no picker. */
export const SPEAKING_LANGS = ["ta", "hi", "te", "en"] as const satisfies readonly Lang[];
export type SpeakingLang = (typeof SPEAKING_LANGS)[number];

/** BCP-47 tags sent to speech engines (and stored with each answer) for each language. */
export const SPEECH_TAGS: Record<Lang, string> = {
  hi: "hi-IN",
  ta: "ta-IN",
  te: "te-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  en: "en-IN",
};

/** "ta-IN" → "ta"; anything unknown → null. */
export function fromTag(tag: string | null | undefined): Lang | null {
  const short = (tag ?? "").toLowerCase().split("-")[0] ?? "";
  return (LANGS as readonly string[]).includes(short) ? (short as Lang) : null;
}
