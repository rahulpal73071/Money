import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildWorkspaceFinancialContext,
  recordAiFailure,
  recordAiUsage,
  requireAuthenticatedAiContext,
  sanitizeErrorMessage,
} from "@/lib/ai/gemini-server";

const ChatSchema = z.object({
  workspaceId: z.string().uuid(),
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().trim().min(1).max(4000),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedAiContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  let body: z.infer<typeof ChatSchema>;
  try {
    body = ChatSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid chat request" }, { status: 400 });
  }

  try {
    let convId = body.conversationId ?? null;
    if (!convId) {
      const { data: created, error: convErr } = await ctx.supabase
        .from("ai_conversations")
        .insert({
          user_id: ctx.userId,
          workspace_id: body.workspaceId,
          title: body.message.slice(0, 60),
        })
        .select("id")
        .single();
      if (convErr || !created) {
        return NextResponse.json({ error: convErr?.message ?? "Failed to create chat" }, { status: 403 });
      }
      convId = created.id;
    }

    const [{ summary }, historyRes] = await Promise.all([
      buildWorkspaceFinancialContext(ctx.supabase, ctx.userId, body.workspaceId),
      ctx.supabase
        .from("ai_messages")
        .select("role, content")
        .eq("conversation_id", convId)
        .order("created_at", { ascending: true })
        .limit(16),
    ]);

    await ctx.supabase.from("ai_messages").insert({
      conversation_id: convId,
      user_id: ctx.userId,
      role: "user",
      content: body.message,
    });

    const historyText = (historyRes.data ?? [])
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");

    const systemInstruction = `You are Money AI, a calm, trustworthy, India-first personal finance assistant.
STRICT GROUNDING RULES:
1. Only state balances, transactions, budgets, goals, debts, and investments that appear in the verified VERIFIED_LEDGER_JSON below.
2. NEVER invent transactions, account balances, stock prices, or historical numbers. If data is missing, state clearly what is missing.
3. Explicitly distinguish ACTUAL LEDGER DATA from ESTIMATES or PROJECTIONS when advising on affordability or savings targets.
4. Use Indian Rupees (₹) with Indian numbering (lakhs/crores where helpful) unless another currency is noted.
5. Keep answers concise, structured with clear bullet points in clean Markdown prose (never output raw JSON).`;

    const prompt = `VERIFIED_LEDGER_JSON:
${JSON.stringify(summary)}

PREVIOUS_MESSAGES:
${historyText || "(start of conversation)"}

USER_QUESTION:
${body.message}`;

    const response = await ctx.ai.models.generateContent({
      model: ctx.model,
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.2,
      },
    });

    const answer = response.text?.trim() || "I could not generate a response right now.";
    const tokens = response.usageMetadata?.totalTokenCount ?? 0;

    await ctx.supabase.from("ai_messages").insert({
      conversation_id: convId,
      user_id: ctx.userId,
      role: "assistant",
      content: answer,
      metadata: { model: ctx.model, tokens },
    });

    await recordAiUsage(
      ctx.supabase,
      ctx.userId,
      ctx.settings.total_requests ?? 0,
      ctx.settings.total_tokens ?? 0,
      tokens
    );

    return NextResponse.json({
      conversationId: convId,
      reply: answer,
      model: ctx.model,
      tokens,
    });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, ctx.apiKey);
    await recordAiFailure(ctx.supabase, ctx.userId, ctx.settings.error_logs, cleanErr);
    return NextResponse.json({ error: cleanErr }, { status: 500 });
  }
}
