"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MenuIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const LINKS = [
  { href: "/", label: "Ask (voice Q&A)" },
  { href: "/map", label: "Section mapper" },
  { href: "/next", label: "What do I file next?" },
  { href: "/fees", label: "Court fee / stamp duty" },
];
const SECONDARY = [
  { href: "/feedback", label: "Give feedback" },
  { href: "/privacy", label: "Privacy & my data" },
];

/** The Radix dropdown. Loaded lazily by Menu.tsx so its code isn't on every first page load. */
export default function MenuPanel({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(true); // mounted in response to the first tap
  const secondary = isAdmin ? [...SECONDARY, { href: "/admin", label: "Admin dashboard" }] : SECONDARY;
  const item = (l: { href: string; label: string }) => (
    <DropdownMenuItem key={l.href} asChild className={pathname === l.href ? "min-h-12 bg-accent font-semibold text-accent-foreground" : "min-h-12"}>
      <Link href={l.href} aria-current={pathname === l.href ? "page" : undefined}>{l.label}</Link>
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu"><MenuIcon className="size-6" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {LINKS.map(item)}
        <DropdownMenuSeparator />
        {secondary.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
