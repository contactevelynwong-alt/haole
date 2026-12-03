"use client";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export type OrbState = "idle" | "listening" | "thinking" | "speaking" | "drawing" | "your_turn";

/** The tutor's avatar: a calm abstract orb that breathes, shimmers while thinking, and pulses with voice amplitude. */
export function Orb({ state = "idle", size = 40, level = 0, className }: { state?: OrbState; size?: number; level?: number; className?: string }) {
  const scale = state === "speaking" ? 1 + Math.min(0.18, level * 0.5) : 1;
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }} aria-hidden>
      <motion.div
        className="absolute inset-0 rounded-full"
        style={{ background: "radial-gradient(circle at 32% 28%, #c7d2fe 0%, #818cf8 30%, #6d28d9 70%, #4c1d95 100%)", boxShadow: "inset 0 -4px 10px rgba(0,0,0,.18), 0 6px 20px -6px rgba(99,102,241,.55)" }}
        animate={{ scale }}
        transition={{ type: "spring", stiffness: 400, damping: 18, mass: 0.4 }}
      />
      <div className={cn("absolute inset-[18%] rounded-full bg-white/35 blur-[3px]", state === "thinking" && "animate-pulse")} style={{ transform: "translate(-12%,-14%)" }} />
      {state === "thinking" && <div className="absolute -inset-1 animate-spin rounded-full border-2 border-transparent [border-top-color:color-mix(in_oklab,var(--accent)_70%,transparent)] [animation-duration:1.4s]" />}
      {(state === "listening" || state === "your_turn") && <div className="breathe absolute inset-0 rounded-full" />}
    </div>
  );
}
