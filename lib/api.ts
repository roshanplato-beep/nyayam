import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { z } from "zod";
import { env } from "./env";
import { clientIp, LIMITS, log, errorMessage, rateLimit, type Limit } from "./security";
import { supabaseServer } from "./supabase";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

export function fail(status: number, message: string) {
  return json({ error: message }, status);
}

export async function parseJson<T extends z.ZodType>(req: Request, schema: T, maxBytes = 16_000): Promise<z.infer<T> | null> {
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

type Ctx = { user: User; supabase: Awaited<ReturnType<typeof supabaseServer>>; ip: string };

/**
 * Wraps an authenticated API route: requires a signed-in user, applies the per-IP global
 * limit plus the given per-user limits, and turns unexpected errors into a generic 500.
 */
export async function withUser(req: Request, limits: Limit[], handler: (ctx: Ctx) => Promise<Response>): Promise<Response> {
  const ip = clientIp(req.headers);
  try {
    if (!(await rateLimit(LIMITS.ipGlobal, ip))) return fail(429, "Too many requests. Please wait a few minutes.");
    const supabase = await supabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return fail(401, "Your session expired. Please reload the page.");
    for (const limit of limits) {
      if (!(await rateLimit(limit, user.id))) return fail(429, "You're going a bit fast. Please wait a few minutes.");
    }
    return await handler({ user, supabase, ip });
  } catch (err) {
    log("error", "api_error", { path: new URL(req.url).pathname, error: errorMessage(err) });
    return fail(500, "Something went wrong. Please try again.");
  }
}

/** Server-side PostHog capture. No PII: distinct_id is the opaque user UUID. */
export function capture(userId: string, event: string, properties: Record<string, unknown> = {}) {
  if (!env.POSTHOG_KEY) return;
  fetch(`${env.POSTHOG_HOST}/i/v0/e/`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: env.POSTHOG_KEY, event, distinct_id: userId, properties: { ...properties, $process_person_profile: false } }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}
