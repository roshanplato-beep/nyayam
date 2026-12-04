// Language handling. There is no language picker: the language comes from Sarvam's
// detection (voice) or from the script of typed text, and the reply uses the same language.

export const LANGUAGE_NAMES: Record<string, string> = {
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
  "hi-IN": "Hindi",
  "en-IN": "English",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "mr-IN": "Marathi",
  "bn-IN": "Bengali",
  "gu-IN": "Gujarati",
  "pa-IN": "Punjabi",
  "od-IN": "Odia",
};

/** Languages Sarvam TTS can speak. Anything else falls back to English. */
export function normaliseLanguage(code: string | null | undefined): string {
  if (code && code in LANGUAGE_NAMES) return code;
  return "en-IN";
}

/** Detects the language of typed text from its script (Latin text is treated as English). */
export function detectScript(text: string): string {
  if (/[஀-௿]/.test(text)) return "ta-IN";
  if (/[ఀ-౿]/.test(text)) return "te-IN";
  if (/[ऀ-ॿ]/.test(text)) return "hi-IN";
  if (/[ಀ-೿]/.test(text)) return "kn-IN";
  if (/[ഀ-ൿ]/.test(text)) return "ml-IN";
  return "en-IN";
}

export const NOT_SURE: Record<string, string> = {
  "en-IN": "I'm not sure, please verify.",
  "ta-IN": "எனக்கு உறுதியாகத் தெரியவில்லை, தயவுசெய்து சரிபார்க்கவும்.",
  "te-IN": "నాకు ఖచ్చితంగా తెలియదు, దయచేసి ధృవీకరించండి.",
  "hi-IN": "मुझे पक्का नहीं पता, कृपया जाँच लें।",
};

/** Label shown on answers that come from the model's general knowledge, not the dataset. */
export const GENERAL_LABEL: Record<string, string> = {
  "en-IN": "General answer, not from our verified sources. Please verify.",
  "ta-IN": "பொதுவான பதில் — எங்கள் சரிபார்க்கப்பட்ட ஆதாரங்களில் இருந்து அல்ல. தயவுசெய்து சரிபார்க்கவும்.",
  "te-IN": "సాధారణ సమాధానం — మా ధృవీకరించిన మూలాల నుండి కాదు. దయచేసి ధృవీకరించండి.",
  "hi-IN": "सामान्य उत्तर — हमारे सत्यापित स्रोतों से नहीं। कृपया जाँच लें।",
};

export function notSureText(language: string): string {
  return NOT_SURE[language] ?? NOT_SURE["en-IN"]!;
}
