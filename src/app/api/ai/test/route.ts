import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";
import { resolveUserApiKey, sanitizeErrorMessage } from "@/lib/ai/gemini-server";

const TestSchema = z.object({
  apiKey: z.string().trim().optional(),
  model: z.string().trim().min(2).max(100).default(DEFAULT_GEMINI_MODEL),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: z.infer<typeof TestSchema>;
  try {
    body = TestSchema.parse(await request.json());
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
    const response = await ai.models.generateContent({
      model: body.model,
      contents: 'Reply with exact JSON: {"ok":true,"status":"connected"}',
      config: {
        responseMimeType: "application/json",
        temperature: 0,
      },
    });

    await supabase
      .from("ai_settings")
      .update({
        last_tested_at: new Date().toISOString(),
        last_test_status: "success",
        last_error: null,
      })
      .eq("user_id", userId);

    return NextResponse.json({
      ok: true,
      model: body.model,
      reply: response.text ?? "Connected",
    });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, keyToUse);
    const replacementMatch = cleanErr.match(/use models\/([a-zA-Z0-9._-]+)/i);
    const suggestedModel = replacementMatch?.[1] ?? null;

    await supabase
      .from("ai_settings")
      .update({
        last_tested_at: new Date().toISOString(),
        last_test_status: "error",
        last_error: cleanErr,
      })
      .eq("user_id", userId);

    return NextResponse.json(
      { error: cleanErr, suggestedModel },
      { status: 400 }
    );
  }
}
