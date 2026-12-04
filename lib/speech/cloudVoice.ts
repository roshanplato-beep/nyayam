/**
 * Natural voice from the server (/api/tts → ElevenLabs). Recent clips are kept in memory so a
 * repeated question does not cost a second request. Guards every `window` use so importing on
 * the server is safe.
 */
import type { Lang } from "@/lib/types";
import type { SpeakResult } from "./types";

const CACHE_LIMIT = 40;
const cache = new Map<string, string>(); // key → object URL

let current: { audio: HTMLAudioElement; finish: (r: SpeakResult) => void } | null = null;

async function clipUrl(text: string, lang: Lang): Promise<string | null> {
  const key = `${lang}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
    });
    if (!res.ok || !(res.headers.get("Content-Type") ?? "").startsWith("audio/")) return null;
    const url = URL.createObjectURL(await res.blob());
    cache.set(key, url);
    if (cache.size > CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) {
        const old = cache.get(oldest);
        if (old) URL.revokeObjectURL(old);
        cache.delete(oldest);
      }
    }
    return url;
  } catch {
    return null;
  }
}

/** Stop the clip that is playing; its speak() resolves "interrupted". */
export function stopCloud(): void {
  const c = current;
  current = null;
  if (c) {
    c.audio.pause();
    c.finish({ spoken: false, reason: "interrupted" });
  }
}

/**
 * Speak with the natural voice. Resolves when the clip ends. Returns null when the voice service
 * could not give a clip (no key, network, error), so the caller can fall back.
 */
export async function speakCloud(text: string, lang: Lang, rate = 1): Promise<SpeakResult | null> {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  stopCloud();
  const url = await clipUrl(text, lang);
  if (!url) return null;
  return new Promise<SpeakResult>((resolve) => {
    const audio = new Audio(url);
    audio.playbackRate = rate;
    let settled = false;
    const finish = (r: SpeakResult): void => {
      if (settled) return;
      settled = true;
      if (current?.audio === audio) current = null;
      resolve(r);
    };
    current = { audio, finish };
    audio.onended = () => finish({ spoken: true });
    audio.onerror = () => finish({ spoken: false, reason: "unsupported" });
    audio.play().catch(() => finish({ spoken: false, reason: "unsupported" }));
  });
}
