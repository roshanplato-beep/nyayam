import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "./env";

// Auth cookies are HTTP-only (never readable by page JS), Secure in production and SameSite=Lax.
// The browser never talks to Supabase directly — every call goes through our server.
export const COOKIE_BASE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export function cookieOptions() {
  return { ...COOKIE_BASE, maxAge: env.SESSION_MAX_HOURS * 3600 };
}

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookieOptions: cookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) {
            store.set(name, value, { ...options, ...COOKIE_BASE });
          }
        } catch {
          // Called from a Server Component: cookies are read-only there; proxy.ts refreshes them.
        }
      },
    },
  });
}

// Service-role client. Bypasses RLS — only used for rate limits, audit logs and account deletion.
export function supabaseAdmin() {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
