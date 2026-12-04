// Upload checks for voice questions: audio only, size-limited, and the declared type must
// match the file's magic bytes (so a renamed non-audio file is rejected).

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // ~25 s of phone audio is far below this
export const MIN_AUDIO_BYTES = 1024;

const ALLOWED_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/wave"];

export function isAllowedAudioType(mime: string): boolean {
  const base = mime.split(";")[0]!.trim().toLowerCase();
  return ALLOWED_TYPES.includes(base);
}

export function sniffAudio(bytes: Uint8Array): string | null {
  const ascii = (start: number, len: number) => String.fromCharCode(...bytes.subarray(start, start + len));
  if (bytes.length < 12) return null;
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  if (ascii(0, 4) === "OggS") return "ogg";
  if (ascii(4, 4) === "ftyp") return "mp4";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE") return "wav";
  if (ascii(0, 3) === "ID3") return "mp3";
  if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0) return (bytes[1]! & 0x06) === 0 ? "aac" : "mp3";
  return null;
}

export const EXTENSION: Record<string, string> = { webm: "webm", ogg: "ogg", mp4: "m4a", wav: "wav", mp3: "mp3", aac: "aac" };
