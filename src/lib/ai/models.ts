export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export interface GeminiModelOption {
  id: string;
  label: string;
}

export const CONFIGURABLE_GEMINI_MODELS: readonly GeminiModelOption[] = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite (Fastest & Recommended)" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite (Fast JSON & Chat)" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash (Balanced)" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Advanced Reasoning)" },
  { id: "gemini-4-helium", label: "Gemini 4 Helium (Deep Reasoning)" },
] as const;

export const PREFERRED_GEMINI_ORDER = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-4-helium",
  "gemini-4-hydrogen",
  "gemini-4-carbon",
  "gemini-4-neon",
] as const;
