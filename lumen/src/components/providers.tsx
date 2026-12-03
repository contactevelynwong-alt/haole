"use client";
import { useEffect } from "react";
import { TooltipProvider } from "@/components/ui/misc";
import { useSettings, applyTheme } from "@/lib/client/settings";
import { SetupGate } from "@/components/setup-gate";

export function Providers({ children }: { children: React.ReactNode }) {
  const load = useSettings((s) => s.load);
  const theme = useSettings((s) => s.settings.theme);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => applyTheme(useSettings.getState().settings);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [theme]);
  return (
    <TooltipProvider>
      <SetupGate>{children}</SetupGate>
    </TooltipProvider>
  );
}
