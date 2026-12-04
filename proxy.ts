import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Runs before every request (Next.js 16 "proxy", formerly middleware):
//  - CSP with a per-request script nonce
//  - same-origin enforcement for API calls (CORS limited to our own domain + CSRF protection)
//  - Supabase session refresh with HTTP-only cookies; anonymous session for new visitors
// API routes enforce authentication themselves (lib/api.ts withUser → 401).

const COOKIE_BASE = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };

function appOrigin(request: NextRequest): string {
  try {
    return new URL(process.env.APP_URL || request.nextUrl.origin).origin;
  } catch {
    return request.nextUrl.origin;
  }
}

function buildCsp(nonce: string): string {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "media-src 'self' blob:",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const origin = appOrigin(request);

  // CORS: no cross-origin access at all. Preflights from other origins are refused, and any
  // state-changing request must carry our own Origin header.
  if (isApi) {
    const reqOrigin = request.headers.get("origin");
    if (request.method === "OPTIONS") return new NextResponse(null, { status: 403 });
    if (request.method !== "GET" && request.method !== "HEAD" && reqOrigin !== origin) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }
    if (reqOrigin && reqOrigin !== origin) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  if (url && anon) {
    const maxHours = Number(process.env.SESSION_MAX_HOURS || "2160");
    const supabase = createServerClient(url, anon, {
      cookieOptions: { ...COOKIE_BASE, maxAge: maxHours * 3600 },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request: { headers: requestHeaders } });
          for (const { name, value, options } of list) response.cookies.set(name, value, { ...options, ...COOKIE_BASE });
        },
      },
    });

    const { data: { user } } = await supabase.auth.getUser();

    // No sign-in screen: first page visit gets an anonymous Supabase user (stable UUID kept in an
    // HTTP-only cookie), so every action is still tied to a user ID and RLS still applies.
    // API calls never create users, and neither do crawlers or link prefetches.
    const isPrefetch = request.headers.has("next-router-prefetch") || request.headers.get("purpose") === "prefetch";
    const isBot = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp/i.test(request.headers.get("user-agent") ?? "");
    if (!user && !isApi && request.method === "GET" && !isPrefetch && !isBot) {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) console.error(JSON.stringify({ level: "error", event: "anonymous_signin_failed", status: error.status, code: error.code }));
    }
  }

  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|manifest.webmanifest).*)"],
};
