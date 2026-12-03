"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Library, Layers, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { Orb } from "@/components/orb";

const items = [
  { href: "/", label: "Home", icon: Home },
  { href: "/library", label: "Library", icon: Library },
  { href: "/review", label: "Review", icon: Layers },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function TopNav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-hairline/70 bg-paper/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <Orb size={22} />
          <span>Lumen</span>
        </Link>
        <nav className="flex items-center gap-1" aria-label="Main">
          {items.map((i) => {
            const active = i.href === "/" ? path === "/" : path.startsWith(i.href);
            return (
              <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium transition", active ? "bg-surface text-ink shadow-hair" : "text-muted hover:text-ink")}>
                <i.icon className="size-4" />
                <span className="hidden sm:inline">{i.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
