import type { Metadata, Viewport } from "next";
import { EB_Garamond } from "next/font/google";
import { headers } from "next/headers";
import Link from "next/link";
import { Menu } from "@/components/Menu";
import { Tracker } from "@/components/Tracker";
import { getViewer } from "@/lib/viewer";
import "./globals.css";

// Headings only (self-hosted at build time, Latin subset). Body text uses the phone's system
// font so Tamil, Telugu and Hindi render with native fonts and nothing extra downloads.
const garamond = EB_Garamond({ subsets: ["latin"], weight: ["600"], display: "swap", variable: "--font-garamond" });

export const metadata: Metadata = {
  title: "Nyaya Voice — prototype",
  description: "Voice-first legal procedure assistant for law students and junior advocates in Tamil Nadu. Study prototype, not legal advice.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets env(safe-area-inset-*) keep content clear of notches and the home bar
  interactiveWidget: "resizes-content", // Android: keyboard shrinks the page so inputs stay visible
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers(); // per-request rendering so the CSP nonce from proxy.ts is applied
  const viewer = await getViewer();
  const app = viewer?.profile ? <Tracker>{children}</Tracker> : children;

  return (
    <html lang="en" className={garamond.variable}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
          Skip to content
        </a>
        {/* Solid header: backdrop blur is expensive to repaint on low-end phone GPUs. */}
        <header className="sticky top-0 z-20 border-b bg-background pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]">
            <Link href="/" className="flex min-h-11 items-center font-heading text-xl font-semibold text-foreground no-underline">
              Nyaya Voice
              <span className="ml-2 align-middle font-sans text-xs font-semibold tracking-wide text-cta uppercase">Prototype</span>
            </Link>
            {viewer?.profile && <Menu isAdmin={viewer.isAdmin} />}
          </div>
        </header>
        <main id="main">{app}</main>
        <p
          role="note"
          className="fixed inset-x-0 bottom-0 z-30 m-0 flex min-h-(--disclaimer-h) items-center justify-center border-t bg-warning px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-center text-sm font-semibold text-warning-foreground"
        >
          Prototype, not legal advice. Always verify with the bare Act and court rules.
        </p>
      </body>
    </html>
  );
}
