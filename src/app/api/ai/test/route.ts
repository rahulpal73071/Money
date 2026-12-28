import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/security/encryption";
import { sanitizeErrorMessage } from "@/lib/ai/gemini-server";

const TestSchema = z.object({
  apiKey: z.string().trim().optional(),
  model: z.string().trim().min(2).max(100).default("gemini-2.5-flash"),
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

  let keyToUse = body.apiKey?.trim() || "";
  if (!keyToUse) {
    const { data: settings } = await supabase
      .from("ai_settings")
      .select("encrypted_api_key")
      .eq("user_id", userId)
      .maybeSingle();

    if (!settings?.encrypted_api_key) {
      return NextResponse.json(
        { error: "Enter an API key or save one first to test the connection." },
        { status: 400 }
      );
    }
    try {
      keyToUse = decryptSecret(settings.encrypted_api_key);
    } catch {
      return NextResponse.json(
        { error: "Failed to decrypt stored key. Re-save your Gemini API key." },
        { status: 500 }
      );
    }
  }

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
    await supabase
      .from("ai_settings")
      .update({
        last_tested_at: new Date().toISOString(),
        last_test_status: "error",
        last_error: cleanErr,
      })
      .eq("user_id", userId);

    return NextResponse.json({ error: cleanErr }, { status: 400 });
  }
}
