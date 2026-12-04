"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CloseIcon, MenuIcon } from "./icons";

const LINKS = [
  { href: "/", label: "Ask (voice Q&A)" },
  { href: "/map", label: "Section mapper" },
  { href: "/next", label: "What do I file next?" },
  { href: "/fees", label: "Court fee / stamp duty" },
  { href: "/feedback", label: "Give feedback" },
  { href: "/privacy", label: "Privacy & my data" },
];

export function Menu({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("click", onClick); };
  }, [open]);

  const links = isAdmin ? [...LINKS, { href: "/admin", label: "Admin dashboard" }] : LINKS;

  return (
    <div className="menu" ref={ref}>
      <button className="btn btn-ghost icon-btn" aria-expanded={open} aria-controls="main-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)}>
        {open ? <CloseIcon size={24} /> : <MenuIcon size={24} />}
      </button>
      {open && (
        <ul id="main-menu" className="menu-panel">
          {links.map((l) => (
            <li key={l.href}><Link href={l.href} aria-current={pathname === l.href ? "page" : undefined}>{l.label}</Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
