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

const ReceiptSchema = z.object({
  workspaceId: z.string().uuid(),
  mimeType: z.string().min(3).max(80),
  base64Data: z.string().min(20),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedAiContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  let body: z.infer<typeof ReceiptSchema>;
  try {
    body = ReceiptSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid receipt payload" }, { status: 400 });
  }

  try {
    const { categories } = await buildWorkspaceFinancialContext(
      ctx.supabase,
      ctx.userId,
      body.workspaceId
    );

    const prompt = `Extract merchant, date (YYYY-MM-DD), total amount (number), suggested categoryId from ${JSON.stringify(
      categories.map((c) => ({ id: c.id, name: c.name }))
    )}, payment method if visible, and line items from this receipt image.
Return ONLY JSON:
{
  "merchant": string,
  "date": "YYYY-MM-DD" | null,
  "totalAmount": number | null,
  "categoryId": string | null,
  "paymentMethod": "upi"|"cash"|"debit_card"|"credit_card"|"other",
  "items": [{ "name": string, "amount": number }],
  "confidenceNote": string
}`;

    const response = await ctx.ai.models.generateContent({
      model: ctx.model,
      contents: [
        { text: prompt },
        {
          inlineData: {
            mimeType: body.mimeType,
            data: body.base64Data,
          },
        },
      ],
      config: {
        responseMimeType: "application/json",
        temperature: 0,
      },
    });

    const extracted = parseJsonResponse(response.text, {});
    const tokens = response.usageMetadata?.totalTokenCount ?? 0;
    await recordAiUsage(
      ctx.supabase,
      ctx.userId,
      ctx.settings.total_requests ?? 0,
      ctx.settings.total_tokens ?? 0,
      tokens
    );

    return NextResponse.json({ extracted });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, ctx.apiKey);
    await recordAiFailure(ctx.supabase, ctx.userId, ctx.settings.error_logs, cleanErr);
    return NextResponse.json({ error: cleanErr }, { status: 500 });
  }
}
