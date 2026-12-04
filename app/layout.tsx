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
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="header">
          <div className="header-inner">
            <Link href="/" className="brand">Nyaya Voice<small>Prototype</small></Link>
            {viewer?.profile && <Menu isAdmin={viewer.isAdmin} />}
          </div>
        </header>
        <main id="main">{app}</main>
        <p className="disclaimer" role="note">Prototype, not legal advice. Always verify with the bare Act and court rules.</p>
      </body>
    </html>
  );
}
