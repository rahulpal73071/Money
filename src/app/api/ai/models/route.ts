import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  CONFIGURABLE_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  PREFERRED_GEMINI_ORDER,
  type GeminiModelOption,
} from "@/lib/ai/models";
import { resolveUserApiKey, sanitizeErrorMessage } from "@/lib/ai/gemini-server";

const DetectSchema = z.object({
  apiKey: z.string().trim().optional(),
});

const EXCLUDED_MODEL_PATTERN =
  /(-image|nano-banana|tts|embedding|veo|lyria|robotics|antigravity-preview|deep-research|gemini-2\.|gemini-1\.)/i;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: z.infer<typeof DetectSchema>;
  try {
    body = DetectSchema.parse(await request.json().catch(() => ({})));
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const resolved = await resolveUserApiKey(supabase, userId, body.apiKey);
  if ("error" in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const keyToUse = resolved.apiKey;

  try {
    const ai = new GoogleGenAI({ apiKey: keyToUse });
    const pager = await ai.models.list();
    const discovered: GeminiModelOption[] = [];
    const seen = new Set<string>();
    const labelMap = new Map(CONFIGURABLE_GEMINI_MODELS.map((m) => [m.id, m.label]));

    for await (const m of pager) {
      const id = (m.name || "").replace(/^models\//, "").trim();
      if (!id || seen.has(id)) continue;
      if (!/^gemini-/i.test(id) || EXCLUDED_MODEL_PATTERN.test(id)) continue;
      if (Array.isArray(m.supportedActions) && !m.supportedActions.includes("generateContent")) {
        continue;
      }
      seen.add(id);
      discovered.push({
        id,
        label: labelMap.get(id) ?? (m.displayName || id),
      });
    }

    const rank = new Map<string, number>(PREFERRED_GEMINI_ORDER.map((id, idx) => [id, idx]));
    discovered.sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));

    const recommendedModel =
      discovered.find((m) => m.id === DEFAULT_GEMINI_MODEL)?.id ??
      discovered[0]?.id ??
      DEFAULT_GEMINI_MODEL;

    return NextResponse.json({
      models: discovered.length > 0 ? discovered : [...CONFIGURABLE_GEMINI_MODELS],
      recommendedModel,
    });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, keyToUse);
    return NextResponse.json({ error: cleanErr }, { status: 400 });
  }
}
