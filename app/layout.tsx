import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Link from "next/link";
// Typography: Figtree for text, EB Garamond for headlines, Noto Sans for Indian scripts.
// Self-hosted; each file has a unicode-range, so a phone downloads only the scripts it shows.
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/600.css";
import "@fontsource/figtree/700.css";
import "@fontsource/eb-garamond/500.css";
import "@fontsource/noto-sans-tamil/400.css";
import "@fontsource/noto-sans-tamil/700.css";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-telugu/700.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/700.css";
import { Menu } from "@/components/Menu";
import { Tracker } from "@/components/Tracker";
import { getViewer } from "@/lib/viewer";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nyayam — prototype",
  description: "Talk to Nyayam about court procedure in Tamil Nadu — in Tamil, Telugu, Hindi or English. Study prototype, not legal advice.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets env(safe-area-inset-*) keep content clear of notches and the home bar
  interactiveWidget: "resizes-content", // Android: keyboard shrinks the page so inputs stay visible
  themeColor: "#fdfcec",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers(); // per-request rendering so the CSP nonce from proxy.ts is applied
  const viewer = await getViewer();
  const app = viewer?.profile ? <Tracker>{children}</Tracker> : children;

  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="sticky top-0 z-20 bg-background pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]">
            <Link href="/" className="flex min-h-11 items-center gap-2 font-heading text-2xl font-medium text-foreground no-underline">
              {/* Round received-stamp mark. */}
              <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                <circle cx="14" cy="14" r="12.5" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" />
                <circle cx="14" cy="14" r="7" fill="var(--color-coral)" />
              </svg>
              Nyayam
              <span className="rounded-full bg-sunk px-2.5 py-0.5 font-sans text-xs font-semibold tracking-wide uppercase">Prototype</span>
            </Link>
            {viewer?.profile && <Menu isAdmin={viewer.isAdmin} />}
          </div>
        </header>
        <main id="main">{app}</main>
        <p
          role="note"
          className="fixed inset-x-0 bottom-0 z-30 m-0 flex min-h-(--disclaimer-h) items-center justify-center bg-warning px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-center text-sm font-semibold text-warning-foreground"
        >
          Prototype, not legal advice. Always verify with the bare Act and court rules.
        </p>
      </body>
    </html>
  );
}
