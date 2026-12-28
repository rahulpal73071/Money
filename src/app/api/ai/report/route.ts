import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildWorkspaceFinancialContext,
  recordAiFailure,
  recordAiUsage,
  requireAuthenticatedAiContext,
  sanitizeErrorMessage,
} from "@/lib/ai/gemini-server";

const ReportSchema = z.object({
  workspaceId: z.string().uuid(),
  reportType: z.enum([
    "weekly_summary",
    "monthly_review",
    "spending_intelligence",
    "savings_insights",
    "cash_flow_scenarios",
  ]),
});

const REPORT_TITLES: Record<z.infer<typeof ReportSchema>["reportType"], string> = {
  weekly_summary: "Weekly Financial Summary",
  monthly_review: "Comprehensive Monthly Financial Review",
  spending_intelligence: "Spending Intelligence (Unusual Spikes, Repeated Purchases, Subscription Waste)",
  savings_insights: "Savings Opportunities & Goal Acceleration Insights",
  cash_flow_scenarios: "3-Month Cash-Flow Projections & Risk Scenarios",
};

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedAiContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  let body: z.infer<typeof ReportSchema>;
  try {
    body = ReportSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid report request" }, { status: 400 });
  }

  try {
    const { summary } = await buildWorkspaceFinancialContext(
      ctx.supabase,
      ctx.userId,
      body.workspaceId
    );

    const systemInstruction = `Generate a ${REPORT_TITLES[body.reportType]} grounded strictly in the provided JSON ledger.
Never fabricate transactions or amounts. Label projections clearly as estimates.`;

    const response = await ctx.ai.models.generateContent({
      model: ctx.model,
      contents: JSON.stringify(summary),
      config: {
        systemInstruction,
        temperature: 0.2,
      },
    });

    const content = response.text?.trim() || "No report generated.";
    const tokens = response.usageMetadata?.totalTokenCount ?? 0;
    await recordAiUsage(
      ctx.supabase,
      ctx.userId,
      ctx.settings.total_requests ?? 0,
      ctx.settings.total_tokens ?? 0,
      tokens
    );

    return NextResponse.json({
      title: REPORT_TITLES[body.reportType],
      content,
      model: ctx.model,
      tokens,
    });
  } catch (err) {
    const cleanErr = sanitizeErrorMessage(err, ctx.apiKey);
    await recordAiFailure(ctx.supabase, ctx.userId, ctx.settings.error_logs, cleanErr);
    return NextResponse.json({ error: cleanErr }, { status: 500 });
  }
}
