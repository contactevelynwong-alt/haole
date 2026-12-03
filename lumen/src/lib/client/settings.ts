"use client";
import { create } from "zustand";

export interface Settings {
  theme: "light" | "dark" | "system";
  boardBg: "blank" | "grid" | "dots" | "lined";
  reducedMotion: boolean;
  voiceEnabled: boolean;
  ttsEngine: "kokoro" | "system";
  kokoroVoice: string;
  systemVoice: string;
  voiceRate: number;
  micDeviceId: string;
  listenMode: "push" | "always";
  autoGlance: "off" | "your_turn" | "always";
  glanceDelayMs: number;
  captions: boolean;
  tutorEffort: "low" | "medium" | "high";
  model: string;
  pomodoro: boolean;
  penColor: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  boardBg: "dots",
  reducedMotion: false,
  voiceEnabled: true,
  ttsEngine: "kokoro",
  kokoroVoice: "af_heart",
  systemVoice: "",
  voiceRate: 1,
  micDeviceId: "",
  listenMode: "always",
  autoGlance: "your_turn",
  glanceDelayMs: 2500,
  captions: true,
  tutorEffort: "low",
  model: "",
  pomodoro: false,
  penColor: "",
};

interface Profile {
  name: string;
  grade: string;
  style: string;
  learnerNotes: string;
}

interface Store {
  loaded: boolean;
  profile: Profile;
  settings: Settings;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pending: Partial<Settings> = {};

export const useSettings = create<Store>((set, get) => ({
  loaded: false,
  profile: { name: "", grade: "High school", style: "stepwise", learnerNotes: "" },
  settings: DEFAULT_SETTINGS,
  async load() {
    try {
      const p = await fetch("/api/profile").then((r) => r.json());
      const settings = { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) };
      set({ loaded: true, profile: { name: p?.name ?? "", grade: p?.grade ?? "High school", style: p?.style ?? "stepwise", learnerNotes: p?.learnerNotes ?? "" }, settings });
      try {
        localStorage.setItem("lumen-theme", settings.theme);
      } catch {}
      applyTheme(settings);
    } catch {
      set({ loaded: true });
    }
  },
  update(patch) {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    applyTheme(settings);
    if (patch.theme)
      try {
        localStorage.setItem("lumen-theme", patch.theme);
      } catch {}
    pending = { ...pending, ...patch };
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const body = { settings: pending };
      pending = {};
      fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
    }, 400);
  },
  async updateProfile(patch) {
    set({ profile: { ...get().profile, ...patch } });
    await fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
  },
}));

export function isDark(theme: Settings["theme"]) {
  if (typeof window === "undefined") return false;
  return theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export function applyTheme(s: Settings) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", isDark(s.theme));
  document.documentElement.classList.toggle("reduce-motion", s.reducedMotion);
}

export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return useSettings.getState().settings.reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
