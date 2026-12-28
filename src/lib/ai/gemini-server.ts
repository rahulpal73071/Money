import { GoogleGenAI } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/security/encryption";
import { computeBudgetMonthSnapshot, computeCashFlowSummary, getCurrentMonthKey } from "@/lib/finance/budget-engine";
import { addMonthsToKey, formatMoney } from "@/lib/finance/currency";
import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";
export { CONFIGURABLE_GEMINI_MODELS, DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";

/**
 * Strips raw Google API keys (`AIza...` and `AQ....`) before storing or returning errors.
 */
export function sanitizeErrorMessage(err: unknown, keyToRedact?: string): string {
  let msg = err instanceof Error ? err.message : String(err ?? "Unknown Gemini API error");
  if (keyToRedact && keyToRedact.length > 6) {
    msg = msg.split(keyToRedact).join("[REDACTED_KEY]");
  }
  msg = msg.replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_KEY]");
  msg = msg.replace(/\bAQ\.[0-9A-Za-z\-_.]{20,}/g, "[REDACTED_KEY]");
  return msg.slice(0, 400);
}

/**
 * Parses JSON returned by Gemini, trimming optional Markdown code fences cleanly.
 */
export function parseJsonResponse<T>(rawText: string | undefined, fallback: T): T {
  const trimmed = (rawText ?? "").trim();
  if (!trimmed) return fallback;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned || "{}") as T;
}

/**
 * Resolves either an explicitly provided key or the encrypted key stored for the user.
 */
export async function resolveUserApiKey(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  explicitKey?: string
): Promise<{ apiKey: string } | { error: string; status: 400 | 500 }> {
  const candidate = explicitKey?.trim() || "";
  if (candidate) {
    return { apiKey: candidate };
  }

  const { data: settings } = await supabase
    .from("ai_settings")
    .select("encrypted_api_key")
    .eq("user_id", userId)
    .maybeSingle();

  if (!settings?.encrypted_api_key) {
    return {
      error: "Enter an API key or save one first.",
      status: 400,
    };
  }

  try {
    return { apiKey: decryptSecret(settings.encrypted_api_key) };
  } catch {
    return {
      error: "Failed to decrypt stored key. Re-save your Gemini API key.",
      status: 500,
    };
  }
}

export async function requireAuthenticatedAiContext() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) {
    return { error: "Unauthorized", status: 401 as const };
  }

  const { data: settings, error } = await supabase
    .from("ai_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !settings) {
    return { error: "AI settings not found", status: 404 as const };
  }
  if (!settings.is_enabled) {
    return {
      error: "Gemini AI is currently disabled. Enable it in Settings → Gemini AI.",
      status: 400 as const,
    };
  }
  if (!settings.encrypted_api_key) {
    return {
      error: "No Gemini API key configured. Add your key in Settings → Gemini AI.",
      status: 400 as const,
    };
  }

  let apiKey = "";
  try {
    apiKey = decryptSecret(settings.encrypted_api_key);
  } catch {
    return {
      error: "Stored API key could not be decrypted. Please re-enter your Gemini API key in Settings.",
      status: 500 as const,
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  return {
    supabase,
    userId,
    ai,
    apiKey,
    model: settings.selected_model || DEFAULT_GEMINI_MODEL,
    settings,
  };
}

export async function recordAiUsage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  prevRequests: number,
  prevTokens: number,
  tokensAdded: number
) {
  await supabase
    .from("ai_settings")
    .update({
      total_requests: prevRequests + 1,
      total_tokens: prevTokens + tokensAdded,
      last_error: null,
    })
    .eq("user_id", userId);
}

export async function recordAiFailure(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  existingLogs: unknown,
  message: string
) {
  const logs = Array.isArray(existingLogs) ? existingLogs : [];
  const nextLogs = [
    { timestamp: new Date().toISOString(), message },
    ...logs,
  ].slice(0, 10);

  await supabase
    .from("ai_settings")
    .update({
      last_error: message,
      error_logs: nextLogs,
    })
    .eq("user_id", userId);
}

export async function buildWorkspaceFinancialContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  workspaceId: string
) {
  // RLS enforces membership on workspaceId
  const [profileRes, accRes, catGrpRes, catRes, allocRes, tgtRes, txRes, goalRes, debtRes, subRes, invRes] =
    await Promise.all([
      supabase.from("profiles").select("is_demo_enabled").eq("id", userId).single(),
      supabase.from("accounts").select("*").eq("workspace_id", workspaceId),
      supabase.from("category_groups").select("*").eq("workspace_id", workspaceId),
      supabase.from("categories").select("*").eq("workspace_id", workspaceId),
      supabase.from("budget_allocations").select("*").eq("workspace_id", workspaceId),
      supabase.from("budget_targets").select("*").eq("workspace_id", workspaceId),
      supabase
        .from("transactions")
        .select("*")
        .eq("workspace_id", workspaceId)
        .is("deleted_at", null)
        .order("transaction_date", { ascending: false })
        .limit(250),
      supabase.from("savings_goals").select("*").eq("workspace_id", workspaceId),
      supabase.from("debts").select("*").eq("workspace_id", workspaceId),
      supabase.from("subscriptions").select("*").eq("workspace_id", workspaceId),
      supabase.from("investment_assets").select("*").eq("workspace_id", workspaceId),
    ]);

  const isDemo = Boolean(profileRes.data?.is_demo_enabled);
  const filterDemo = <T extends { is_demo?: boolean }>(rows: T[] | null | undefined) =>
    (rows ?? []).filter((r) => Boolean(r.is_demo) === isDemo);

  const accounts = filterDemo(accRes.data).map((a) => ({
    ...a,
    opening_balance: Number(a.opening_balance),
    current_balance: Number(a.current_balance),
    credit_limit: a.credit_limit ? Number(a.credit_limit) : null,
  }));
  const categoryGroups = filterDemo(catGrpRes.data);
  const categories = filterDemo(catRes.data);
  const allocations = filterDemo(allocRes.data).map((a) => ({
    ...a,
    assigned_amount: Number(a.assigned_amount),
  }));
  const targets = filterDemo(tgtRes.data).map((t) => ({
    ...t,
    target_amount: Number(t.target_amount),
  }));
  const transactions = filterDemo(txRes.data).map((t) => ({
    ...t,
    amount: Number(t.amount),
  }));
  const goals = filterDemo(goalRes.data);
  const debts = filterDemo(debtRes.data);
  const subscriptions = filterDemo(subRes.data);
  const investments = filterDemo(invRes.data);

  const currMonth = getCurrentMonthKey();
  const prevMonth = addMonthsToKey(currMonth, -1);

  const budgetSnap = computeBudgetMonthSnapshot({
    monthKey: currMonth,
    accounts,
    categoryGroups,
    categories,
    allocations,
    targets,
    transactions,
  });

  const currCf = computeCashFlowSummary(transactions, `${currMonth}-01`, `${currMonth}-31`);
  const prevCf = computeCashFlowSummary(transactions, `${prevMonth}-01`, `${prevMonth}-31`);

  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const accNameMap = new Map(accounts.map((a) => [a.id, a.name]));

  const summary = {
    dataMode: isDemo ? "DEMO_SAMPLE_DATA" : "ACTUAL_USER_LEDGER",
    currentDate: new Date().toISOString().slice(0, 10),
    currentMonth: currMonth,
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      balanceINR: a.current_balance,
      isBudgetAccount: a.is_budget_account,
    })),
    budgetSnapshot: {
      readyToAssignINR: budgetSnap.readyToAssign,
      totalAssignedINR: budgetSnap.totalAssignedThisMonth,
      overspentTotalINR: budgetSnap.overspentTotal,
      underfundedTotalINR: budgetSnap.underfundedTotal,
      categories: Object.values(budgetSnap.categoryMap).map((r) => ({
        id: r.category.id,
        name: r.category.name,
        assignedINR: r.assigned,
        spentOrActivityINR: r.activity,
        availableINR: r.available,
        status: r.status,
      })),
    },
    cashFlow: {
      currentMonth: currCf,
      previousMonth: prevCf,
      categorySpendingCurrentMonth: Object.entries(currCf.byCategory).map(([id, amt]) => ({
        category: catNameMap.get(id) ?? "Other",
        amountINR: amt,
        formatted: formatMoney(amt),
      })),
    },
    goals: goals.map((g) => ({
      name: g.name,
      savedINR: Number(g.current_amount),
      targetINR: Number(g.target_amount),
      targetDate: g.target_date,
      monthlyContributionINR: Number(g.monthly_contribution),
      status: g.status,
    })),
    debts: debts.map((d) => ({
      name: d.name,
      type: d.debt_type,
      outstandingINR: Number(d.outstanding_amount),
      interestRatePct: Number(d.interest_rate),
      emiINR: Number(d.emi_amount),
      remainingMonths: d.remaining_tenure_months,
    })),
    subscriptions: subscriptions.map((s) => ({
      name: s.name,
      amountINR: Number(s.amount),
      frequency: s.frequency,
      nextDueDate: s.next_due_date,
      status: s.status,
    })),
    investments: investments.map((i) => ({
      name: i.name,
      assetClass: i.asset_class,
      investedINR: Number(i.invested_amount),
      currentValueINR: Number(i.current_value),
    })),
    recentTransactions: transactions.slice(0, 45).map((t) => ({
      date: t.transaction_date,
      type: t.type,
      amountINR: t.amount,
      merchant: t.merchant_name,
      description: t.description,
      category: t.category_id ? catNameMap.get(t.category_id) ?? "Uncategorized" : t.type,
      account: accNameMap.get(t.account_id) ?? "Account",
      paymentMethod: t.payment_method,
    })),
  };

  return { summary, accounts, categories };
}
