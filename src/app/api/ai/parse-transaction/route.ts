import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildWorkspaceFinancialContext,
  parseJsonResponse,
  recordAiFailure,
  recordAiUsage,
  requireAuthenticatedAiContext,
  sanitizeErrorMessage,
} from "@/lib/ai/gemini-server";

const ParseSchema = z.object({
  workspaceId: z.string().uuid(),
  prompt: z.string().trim().min(2).max(500),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedAiContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  let body: z.infer<typeof ParseSchema>;
  try {
    body = ParseSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid transaction text" }, { status: 400 });
  }

  try {
    const { accounts, categories } = await buildWorkspaceFinancialContext(
      ctx.supabase,
      ctx.userId,
      body.workspaceId
    );

    const today = new Date().toISOString().slice(0, 10);
    const systemPrompt = `Extract a personal finance transaction from natural language into strict JSON.
Today's date is ${today}.
Available categories (pick best id or null): ${JSON.stringify(
      categories.map((c) => ({ id: c.id, name: c.name }))
    )}
Available accounts (pick best id or null): ${JSON.stringify(
      accounts.map((a) => ({ id: a.id, name: a.name, type: a.type }))
    )}
Allowed types: "expense", "income", "transfer", "refund".
Allowed paymentMethod: "upi", "cash", "debit_card", "credit_card", "neft", "rtgs", "imps", "netbanking", "auto_debit", "other".
Return ONLY JSON with keys:
{
  "amount": number,
  "type": "expense"|"income"|"transfer"|"refund",
  "date": "YYYY-MM-DD",
  "merchant": string,
  "description": string,
  "categoryId": string | null,
  "accountId": string | null,
  "paymentMethod": string,
  "needsConfirmation": boolean,
  "ambiguityReason": string | null
}`;

    const response = await ctx.ai.models.generateContent({
      model: ctx.model,
      contents: body.prompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        temperature: 0,
      },
    });

    const parsed = parseJsonResponse(response.text, {});
    const tokens = response.usageMetadata?.totalTokenCount ?? 0;
    await recordAiUsage(
      ctx.supabase,
      ctx.userId,
      ctx.settings.total_requests ?? 0,
      ctx.settings.total_tokens ?? 0,
      tokens
    );

    return NextResponse.json({ parsed });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, ctx.apiKey);
    await recordAiFailure(ctx.supabase, ctx.userId, ctx.settings.error_logs, cleanErr);
    return NextResponse.json({ error: cleanErr }, { status: 500 });
  }
}
