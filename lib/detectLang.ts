import { SPEAKING_LANGS, type Lang, type SpeakingLang } from "@/lib/types";

/**
 * Which language a person is speaking, from the words.
 *
 * - Hindi, Tamil, Telugu, Kannada and Malayalam each have their own script. People mix English
 *   words into them ("என் pension இன்னும் வரவில்லை"), so a few letters of an Indian script are
 *   enough: that script decides, however many English words are mixed in.
 * - Hindi, Tamil and Telugu are also often written in English letters ("mera pension band ho
 *   gaya", "en pension varala"). Common everyday words of each are recognised; two or more such
 *   words decide the language. Otherwise Latin letters mean English.
 */
const SCRIPTS: ReadonlyArray<{ lang: Lang; from: number; to: number }> = [
  { lang: "hi", from: 0x0900, to: 0x097f },
  { lang: "ta", from: 0x0b80, to: 0x0bff },
  { lang: "te", from: 0x0c00, to: 0x0c7f },
  { lang: "kn", from: 0x0c80, to: 0x0cff },
  { lang: "ml", from: 0x0d00, to: 0x0d7f },
];

/** At least this many letters of an Indian script make it the language, whatever else is mixed in. */
const MIN_SCRIPT_LETTERS = 3;

/** Everyday words of romanized Hindi, Tamil and Telugu (machine-assisted; needs native review). */
const ROMANIZED: Record<"hi" | "ta" | "te", ReadonlySet<string>> = {
  hi: new Set([
    "mera", "meri", "mere", "mujhe", "hai", "hain", "nahi", "nahin", "gaya", "gayi", "gaye", "kya", "aur",
    "raha", "rahi", "abhi", "tak", "kab", "kaise", "paisa", "paise", "mila", "mili", "band", "ka", "ki", "ke",
    "ko", "se", "hum", "humara", "hamara", "aap", "mein", "kar", "diya", "liya", "sarkari", "yojana",
    "chhatravritti", "vidhwa", "budhapa", "beti", "beta", "pati", "pita", "ghar", "aaya", "aayi", "rukh", "ruk",
  ]),
  ta: new Set([
    "en", "enakku", "ennoda", "enga", "illa", "illai", "varala", "varalai", "varavillai", "aayiduchu", "aachu",
    "ponadhu", "pochu", "panna", "pannunga", "vendum", "venum", "kodukkala", "nikkuthu", "ninnuduchu",
    "ninnu", "theriyala", "theriyadhu", "inga", "anga", "oyvoothiyam", "udhavithogai", "kudumba", "attai",
    "kanavar", "ponnu", "paiyan", "innum", "romba", "kidaikkala", "kidaikkavillai", "panam", "nirutham",
  ]),
  te: new Set([
    "naa", "maa", "naaku", "raaledu", "raledu", "ledu", "ivvaledu", "cheyyandi", "chesanu", "kaavali",
    "ochindi", "raadu", "pinchan", "nenu", "meeru", "inka", "ammayi", "abbayi", "bharta", "dabbulu", "aagipoyindi",
  ]),
};

function scriptCounts(text: string): Map<Lang, number> {
  const counts = new Map<Lang, number>();
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0) ?? 0;
    let lang: Lang | null = null;
    if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) lang = "en";
    else {
      for (const s of SCRIPTS) {
        if (code >= s.from && code <= s.to) {
          lang = s.lang;
          break;
        }
      }
    }
    if (lang) counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  return counts;
}

/** The language of the script with the most letters (Latin letters count as English). */
export function detectScriptLanguage(text: string): Lang | null {
  let best: Lang | null = null;
  let bestCount = 0;
  for (const [lang, n] of scriptCounts(text)) {
    if (n > bestCount) {
      best = lang;
      bestCount = n;
    }
  }
  return best;
}

/** The Indian script in the text, if it has enough letters to count, even when English is mixed in. */
function indianScript(text: string): Lang | null {
  let best: Lang | null = null;
  let bestCount = 0;
  for (const [lang, n] of scriptCounts(text)) {
    if (lang !== "en" && n >= MIN_SCRIPT_LETTERS && n > bestCount) {
      best = lang;
      bestCount = n;
    }
  }
  return best;
}

/** Hindi, Tamil or Telugu written in English letters, when two or more of its everyday words appear. */
export function detectRomanized(text: string): "hi" | "ta" | "te" | null {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const score = { hi: 0, ta: 0, te: 0 };
  for (const w of words) {
    for (const lang of ["hi", "ta", "te"] as const) if (ROMANIZED[lang].has(w)) score[lang]++;
  }
  const ranked = (["hi", "ta", "te"] as const).map((l) => [l, score[l]] as const).sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  if (!first || first[1] < 2) return null;
  if (second && second[1] === first[1]) return null;
  return first[0];
}

export function isSpeakingLang(lang: Lang | null | undefined): lang is SpeakingLang {
  return lang !== null && lang !== undefined && (SPEAKING_LANGS as readonly string[]).includes(lang);
}

/**
 * The language to talk in, from what the person said. An Indian script in the words decides;
 * then a language reported by the speech service (Wispr Flow detects it from the audio); then
 * romanized everyday words; then English.
 */
export function detectSpeakingLang(text: string, reported?: Lang): SpeakingLang | null {
  const greeting = greetingLanguage(text);
  if (greeting) return greeting;
  const script = indianScript(text);
  if (script) return isSpeakingLang(script) ? script : null;
  if (isSpeakingLang(reported) && reported !== "en") return reported;
  const romanized = detectRomanized(text);
  if (romanized) return romanized;
  if (isSpeakingLang(reported)) return reported;
  return detectScriptLanguage(text) === "en" ? "en" : null;
}

/** Greetings that, said alone, tell the language (machine-assisted; native review). */
const GREETINGS: Record<SpeakingLang, readonly string[]> = {
  ta: ["vanakkam", "வணக்கம்", "vanakam"],
  hi: ["namaste", "namaskar", "नमस्ते", "नमस्कार", "pranam", "प्रणाम"],
  te: ["namaskaram", "namaskaaram", "నమస్కారం", "నమస్తే"],
  en: ["hello", "hi", "good morning", "good afternoon", "good evening", "hey"],
};

/** The language of a greeting said on its own (with "sir", "ji", "madam" allowed), else null. */
export function greetingLanguage(text: string): SpeakingLang | null {
  const t = text.normalize("NFC").toLowerCase().replace(/[.,!?।]/g, " ").replace(/(^|\s)(sir|ji|madam|amma|anna)(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  for (const lang of SPEAKING_LANGS) if (GREETINGS[lang].includes(t)) return lang;
  return null;
}

/**
 * During the conversation: a clear change of language in what the person said, else null.
 * An Indian script or romanized Hindi/Tamil/Telugu is a clear sign. English letters alone are
 * not (names and places are often said in English), so English needs a question or a full
 * sentence of at least seven words.
 */
export function languageSwitch(text: string, current: Lang, isQuestion: boolean): SpeakingLang | null {
  const greeting = greetingLanguage(text);
  if (greeting && greeting !== current) return greeting;
  const lang = detectSpeakingLang(text);
  if (!lang || lang === current) return null;
  if (lang !== "en") return lang;
  const words = text.trim().split(/\s+/).filter((w) => /[a-z]/i.test(w));
  return isQuestion || words.length >= 7 ? "en" : null;
}
