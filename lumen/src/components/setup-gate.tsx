"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Terminal, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Orb } from "@/components/orb";

type Health = { ok: boolean; reason?: string } | null;

/** Checks the Claude Code login once per browser session; shows a friendly setup screen if it fails. */
export function SetupGate({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = useState<Health>(null);
  const [checking, setChecking] = useState(false);

  const check = async (force = false) => {
    setChecking(true);
    try {
      const h = await fetch("/api/health" + (force ? "?force=1" : "")).then((r) => r.json());
      setHealth(h);
      if (h.ok) sessionStorage.setItem("lumen-ok", "1");
    } catch {
      setHealth({ ok: false, reason: "Could not reach the Lumen server." });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    let ok = false;
    try {
      ok = sessionStorage.getItem("lumen-ok") === "1";
    } catch {}
    if (ok) setHealth({ ok: true });
    else check();
    const onAuth = () => {
      try {
        sessionStorage.removeItem("lumen-ok");
      } catch {}
      setHealth({ ok: false, reason: "Claude reported that you are not signed in." });
    };
    window.addEventListener("lumen:auth-error", onAuth);
    return () => window.removeEventListener("lumen:auth-error", onAuth);
  }, []);

  if (health?.ok) return <>{children}</>;
  if (!health)
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="flex flex-col items-center gap-5">
          <Orb state="thinking" size={56} />
          <p className="text-sm text-muted">Connecting to Claude…</p>
        </div>
      </div>
    );
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-3xl border border-hairline bg-surface p-8 shadow-lift">
        <Orb state="idle" size={44} />
        <h1 className="mt-6 text-2xl font-semibold">Sign in to Claude</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">Lumen uses your Claude Code login — no API key needed. Run <code className="rounded-md bg-surface-2 px-1.5 py-0.5 text-ink">claude</code> in a terminal and sign in, then click Retry.</p>
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 font-mono text-sm">
          <Terminal className="size-4 text-muted" />
          <span>claude</span>
          <span className="text-faint">→ /login</span>
        </div>
        {health.reason && <p className="mt-4 line-clamp-3 text-xs text-faint">Details: {health.reason}</p>}
        <Button variant="primary" size="lg" className="mt-6 w-full" onClick={() => check(true)} disabled={checking}>
          <RotateCw className={checking ? "animate-spin" : ""} /> {checking ? "Checking…" : "Retry"}
        </Button>
      </motion.div>
    </div>
  );
}
