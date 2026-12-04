"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { MenuIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// The dropdown (Radix + positioning code) is only downloaded when someone touches the menu,
// which keeps it off every page's first load on slow phone connections.
const loadPanel = () => import("./MenuPanel");
const MenuPanel = dynamic(loadPanel, { ssr: false, loading: () => <MenuButton /> });

function MenuButton(props: React.ComponentProps<typeof Button>) {
  return <Button variant="ghost" size="icon" aria-label="Open menu" aria-haspopup="menu" {...props}><MenuIcon className="size-6" /></Button>;
}

export function Menu({ isAdmin }: { isAdmin: boolean }) {
  const [active, setActive] = useState(false);
  if (active) return <MenuPanel isAdmin={isAdmin} />;
  return <MenuButton onPointerDown={() => void loadPanel()} onFocus={() => void loadPanel()} onClick={() => setActive(true)} />;
}
