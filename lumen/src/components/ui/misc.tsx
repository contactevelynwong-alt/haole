"use client";
import * as React from "react";
import { Popover as P, Tooltip as T, Switch as S, Slider as SL } from "radix-ui";
import { cn } from "@/lib/utils";

export const TooltipProvider = T.Provider;
export function Tip({ label, shortcut, children, side = "top" }: { label: string; shortcut?: string; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <T.Root delayDuration={350}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={8} className="z-[60] flex items-center gap-2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-paper shadow-md">
          {label}
          {shortcut && <kbd className="rounded bg-paper/15 px-1.5 py-px font-sans text-[10px]">{shortcut}</kbd>}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export function PopoverContent({ className, ...props }: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content sideOffset={8} className={cn("z-[60] rounded-2xl border border-hairline bg-surface p-3 shadow-lift outline-none data-[state=open]:animate-[popin_.16s_ease-out]", className)} {...props} />
    </P.Portal>
  );
}

export function Switch({ className, ...props }: React.ComponentProps<typeof S.Root>) {
  return (
    <S.Root className={cn("relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full bg-hairline transition-colors data-[state=checked]:bg-accent", className)} {...props}>
      <S.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-md transition-transform duration-200 data-[state=checked]:translate-x-[18px]" />
    </S.Root>
  );
}

export function Slider({ className, ...props }: React.ComponentProps<typeof SL.Root>) {
  return (
    <SL.Root className={cn("relative flex h-5 w-full touch-none select-none items-center", className)} {...props}>
      <SL.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-hairline">
        <SL.Range className="absolute h-full accent-gradient" />
      </SL.Track>
      <SL.Thumb className="block size-4 rounded-full border border-hairline bg-white shadow-md outline-none focus-visible:ring-4 focus-visible:ring-accent/20" aria-label="Value" />
    </SL.Root>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" className={cn("inline-flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("rounded-lg font-medium transition-all duration-200", size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-[13px]", value === o.value ? "bg-surface text-ink shadow-hair" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({ className, style, children }: { className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide", className)} style={style}>
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-hairline bg-surface-2 px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted shadow-hair">{children}</kbd>;
}
