import { createHash } from "node:crypto";
import { env } from "./env";
import { supabaseAdmin } from "./supabase";

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------
export function clientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? "0.0.0.0";
}

export function hashValue(value: string): string {
  return createHash("sha256").update(`${env.LOG_SALT}:${value}`).digest("hex").slice(0, 24);
}

// ---------------------------------------------------------------------------
// Logging without personal data or secrets
// ---------------------------------------------------------------------------
const SENSITIVE_KEY = /(key|token|secret|password|authorization|cookie|email|phone|name|question|transcript)/i;
const SECRET_LIKE = /(AIza[0-9A-Za-z_-]{20,}|eyJ[0-9A-Za-z_-]{20,}\.[0-9A-Za-z_-]+\.[0-9A-Za-z_-]+|sk_[0-9A-Za-z]{16,}|phc_[0-9A-Za-z]{16,})/g;
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[depth]";
  if (typeof value === "string") return value.replace(SECRET_LIKE, "[redacted]").replace(EMAIL_LIKE, "[email]").slice(0, 300);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => scrub(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : scrub(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function log(level: "info" | "warn" | "error", event: string, meta: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...(scrub(meta) as object) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Security audit trail (failed logins, admin access, deletions). Never throws. */
export async function audit(event: string, opts: { userId?: string | null; ip?: string; meta?: Record<string, unknown> } = {}) {
  try {
    await supabaseAdmin().from("audit_log").insert({
      event,
      user_id: opts.userId ?? null,
      ip_hash: opts.ip ? hashValue(opts.ip) : null,
      meta: scrub(opts.meta ?? {}) as object,
    });
  } catch (err) {
    log("error", "audit_write_failed", { event, error: errorMessage(err) });
  }
}

// ---------------------------------------------------------------------------
// Rate limiting (per user and per IP) — protects the free API quotas.
// A per-instance memory window catches bursts; the Postgres window is shared across instances.
// ---------------------------------------------------------------------------
const memory = new Map<string, { windowStart: number; hits: number }>();

function memoryHit(key: string, windowSec: number, max: number): boolean {
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSec * 1000));
  const entry = memory.get(key);
  if (!entry || entry.windowStart !== windowStart) {
    memory.set(key, { windowStart, hits: 1 });
    if (memory.size > 5000) memory.clear();
    return true;
  }
  entry.hits += 1;
  return entry.hits <= max;
}

export type Limit = { name: string; windowSec: number; max: number };

export const LIMITS = {
  askUser: { name: "ask_user", windowSec: 600, max: 25 },
  askIp: { name: "ask_ip", windowSec: 600, max: 60 },
  voiceUser: { name: "voice_user", windowSec: 600, max: 25 },
  ttsUser: { name: "tts_user", windowSec: 600, max: 80 }, // hands-free speaks every reply
  lookupUser: { name: "lookup_user", windowSec: 600, max: 120 },
  writeUser: { name: "write_user", windowSec: 600, max: 300 },
  ipGlobal: { name: "ip_global", windowSec: 600, max: 600 },
  adminUser: { name: "admin_user", windowSec: 600, max: 60 },
} satisfies Record<string, Limit>;

export async function rateLimit(limit: Limit, subject: string): Promise<boolean> {
  const key = `${limit.name}:${hashValue(subject)}`;
  if (!memoryHit(key, limit.windowSec, limit.max)) return false;
  try {
    const { data, error } = await supabaseAdmin().rpc("rate_limit_hit", {
      p_key: key,
      p_window_seconds: limit.windowSec,
      p_max: limit.max,
    });
    if (error) throw error;
    return data === true;
  } catch (err) {
    log("warn", "rate_limit_db_unavailable", { limit: limit.name, error: errorMessage(err) });
    return true; // memory window already enforced
  }
}
