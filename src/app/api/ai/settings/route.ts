import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { encryptSecret, getKeyLast4 } from "@/lib/security/encryption";
import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";

const SaveSchema = z.object({
  apiKey: z.string().trim().min(10).max(256).optional(),
  selectedModel: z.string().trim().min(2).max(100),
  isEnabled: z.boolean(),
});

export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("ai_settings")
    .select(
      "key_last4, selected_model, is_enabled, total_requests, total_tokens, last_tested_at, last_test_status, last_error, error_logs, updated_at"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    hasKey: Boolean(data?.key_last4),
    keyLast4: data?.key_last4 ?? null,
    selectedModel: data?.selected_model ?? DEFAULT_GEMINI_MODEL,
    isEnabled: Boolean(data?.is_enabled),
    totalRequests: data?.total_requests ?? 0,
    totalTokens: data?.total_tokens ?? 0,
    lastTestedAt: data?.last_tested_at ?? null,
    lastTestStatus: data?.last_test_status ?? "untested",
    lastError: data?.last_error ?? null,
    errorLogs: Array.isArray(data?.error_logs) ? data.error_logs : [],
  });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: z.infer<typeof SaveSchema>;
  try {
    body = SaveSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid AI settings payload" }, { status: 400 });
  }

  const updatePayload: Record<string, unknown> = {
    user_id: userId,
    selected_model: body.selectedModel,
    is_enabled: body.isEnabled,
  };

  if (body.apiKey) {
    try {
      updatePayload.encrypted_api_key = encryptSecret(body.apiKey);
      updatePayload.key_last4 = getKeyLast4(body.apiKey);
      updatePayload.last_test_status = "untested";
      updatePayload.last_error = null;
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to encrypt API key" },
        { status: 500 }
      );
    }
  }

  const { error } = await supabase
    .from("ai_settings")
    .upsert(updatePayload, { onConflict: "user_id" });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    hasKey: body.apiKey ? true : undefined,
    keyLast4: body.apiKey ? getKeyLast4(body.apiKey) : undefined,
  });
}

export async function DELETE() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase
    .from("ai_settings")
    .update({
      encrypted_api_key: null,
      key_last4: null,
      is_enabled: false,
      last_test_status: "untested",
      last_error: null,
    })
    .eq("user_id", userId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
