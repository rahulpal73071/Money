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

const PlanSchema = z.object({
  workspaceId: z.string().uuid(),
  prompt: z.string().trim().min(3).max(1000),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedAiContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  let body: z.infer<typeof PlanSchema>;
  try {
    body = PlanSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid budget planner request" }, { status: 400 });
  }

  try {
    const { summary, categories } = await buildWorkspaceFinancialContext(
      ctx.supabase,
      ctx.userId,
      body.workspaceId
    );

    const systemInstruction = `You are Money's zero-based AI Budget Planner.
Given the user's request and their actual goals, debts, subscriptions, and spending history, allocate EVERY rupee cleanly across the user's EXISTING categories without exceeding the stated income.
Existing categories: ${JSON.stringify(categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind })))}
User financial context: ${JSON.stringify({
      goals: summary.goals,
      debts: summary.debts,
      subscriptions: summary.subscriptions,
      recentCategorySpend: summary.cashFlow.categorySpendingCurrentMonth,
    })}
Return ONLY JSON:
{
  "totalBudget": number,
  "rationale": string,
  "allocations": [
    { "categoryId": string, "categoryName": string, "amount": number, "reason": string }
  ]
}`;

    const response = await ctx.ai.models.generateContent({
      model: ctx.model,
      contents: body.prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    });

    const plan = parseJsonResponse(response.text, {});
    const tokens = response.usageMetadata?.totalTokenCount ?? 0;
    await recordAiUsage(
      ctx.supabase,
      ctx.userId,
      ctx.settings.total_requests ?? 0,
      ctx.settings.total_tokens ?? 0,
      tokens
    );

    return NextResponse.json({ plan });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, ctx.apiKey);
    await recordAiFailure(ctx.supabase, ctx.userId, ctx.settings.error_logs, cleanErr);
    return NextResponse.json({ error: cleanErr }, { status: 500 });
  }
}
