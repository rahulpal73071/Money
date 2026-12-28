import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type {
  Account,
  BudgetAllocation,
  BudgetTarget,
  Category,
  CategoryGroup,
  Debt,
  FinancialChallenge,
  InvestmentAsset,
  Profile,
  Reminder,
  SavingsGoal,
  Transaction,
  UserPreferences,
  Workspace,
} from "@/lib/finance/types";
import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";
import type { Subscription } from "@/lib/finance/types";
import type { SmartRule } from "@/lib/finance/rules";

export interface WorkspaceBootstrapData {
  userId: string;
  profile: Profile;
  preferences: UserPreferences;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  isDemo: boolean;
  accounts: Account[];
  categoryGroups: CategoryGroup[];
  categories: Category[];
  allocations: BudgetAllocation[];
  targets: BudgetTarget[];
  templates: Array<{ id: string; name: string; allocations: Array<{ category_id: string; assigned_amount: number }> }>;
  transactions: Transaction[];
  goals: SavingsGoal[];
  debts: Debt[];
  subscriptions: Subscription[];
  investments: InvestmentAsset[];
  reminders: Reminder[];
  challenges: FinancialChallenge[];
  rules: SmartRule[];
  aiStatus: {
    hasKey: boolean;
    keyLast4: string | null;
    selectedModel: string;
    isEnabled: boolean;
  };
}

export async function loadWorkspaceBootstrap(): Promise<WorkspaceBootstrapData> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    redirect("/login");
  }

  const [profileRes, prefsRes, memberRes, aiRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).single(),
    supabase.from("user_preferences").select("*").eq("user_id", userId).single(),
    supabase
      .from("workspace_members")
      .select("role, workspace:workspaces(id, name, kind, currency, owner_id)")
      .eq("user_id", userId),
    supabase
      .from("ai_settings")
      .select("key_last4, selected_model, is_enabled")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (!profileRes.data) {
    redirect("/login");
  }

  const profile: Profile = {
    id: profileRes.data.id,
    email: profileRes.data.email,
    full_name: profileRes.data.full_name ?? "",
    avatar_url: profileRes.data.avatar_url ?? null,
    app_role: profileRes.data.app_role,
    onboarding_completed: Boolean(profileRes.data.onboarding_completed),
    is_demo_enabled: Boolean(profileRes.data.is_demo_enabled),
  };

  const rawPrefs = prefsRes.data;
  const preferences: UserPreferences = {
    user_id: userId,
    currency: rawPrefs?.currency ?? "INR",
    date_format: rawPrefs?.date_format ?? "DD/MM/YYYY",
    financial_year_start_month: Number(rawPrefs?.financial_year_start_month ?? 4),
    number_format: rawPrefs?.number_format ?? "indian",
    theme: rawPrefs?.theme ?? "light",
    privacy_mode: Boolean(rawPrefs?.privacy_mode),
    salary_frequency: rawPrefs?.salary_frequency ?? "monthly",
    monthly_income_estimate: Number(rawPrefs?.monthly_income_estimate ?? 0),
    dashboard_layout: rawPrefs?.dashboard_layout ?? {
      widgets: [
        "net_worth",
        "cash_vs_debt",
        "income_expense_chart",
        "spending_trend",
        "category_breakdown",
        "recent_transactions",
        "upcoming_bills",
        "goal_progress",
        "budget_health",
        "financial_insights",
      ],
    },
    exchange_rates: rawPrefs?.exchange_rates ?? {
      INR: 1,
      USD: 84.5,
      EUR: 91.2,
      GBP: 107.4,
      AED: 23.0,
      SGD: 63.1,
    },
    notification_prefs: rawPrefs?.notification_prefs ?? {
      bill_reminders: true,
      budget_alerts: true,
      goal_milestones: true,
      subscription_renewals: true,
    },
  };

  const workspaces: Workspace[] = [];
  for (const row of memberRes.data ?? []) {
    const ws = Array.isArray(row.workspace) ? row.workspace[0] : row.workspace;
    if (ws) {
      workspaces.push({
        id: ws.id,
        name: ws.name,
        kind: ws.kind,
        currency: ws.currency,
        owner_id: ws.owner_id,
        role: row.role,
      });
    }
  }

  const cookieStore = await cookies();
  const requestedWsId = cookieStore.get("money_workspace_id")?.value;
  const activeWorkspace =
    workspaces.find((w) => w.id === requestedWsId) ??
    workspaces.find((w) => w.kind === "personal") ??
    workspaces[0];

  if (!activeWorkspace) {
    redirect("/login");
  }

  const wsId = activeWorkspace.id;
  const isDemo = profile.is_demo_enabled;

  const [
    accountsRes,
    groupsRes,
    categoriesRes,
    allocRes,
    targetsRes,
    templatesRes,
    txRes,
    splitsRes,
    txTagsRes,
    goalsRes,
    debtsRes,
    subsRes,
    invRes,
    remRes,
    chalRes,
    rulesRes,
    receiptsRes,
  ] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("sort_order", { ascending: true }),
    supabase
      .from("category_groups")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("sort_order", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("sort_order", { ascending: true }),
    supabase
      .from("budget_allocations")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo),
    supabase
      .from("budget_targets")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo),
    supabase
      .from("budget_templates")
      .select("id, name, allocations")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo),
    supabase
      .from("transactions")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .is("deleted_at", null)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1500),
    supabase
      .from("transaction_splits")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo),
    supabase
      .from("transaction_tags")
      .select("transaction_id, tag:tags(name)")
      .eq("workspace_id", wsId),
    supabase
      .from("savings_goals")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("created_at", { ascending: true }),
    supabase
      .from("debts")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("created_at", { ascending: true }),
    supabase
      .from("subscriptions")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("next_due_date", { ascending: true }),
    supabase
      .from("investment_assets")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("current_value", { ascending: false }),
    supabase
      .from("reminders")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("due_date", { ascending: true }),
    supabase
      .from("financial_challenges")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo)
      .order("created_at", { ascending: false }),
    supabase
      .from("recurring_rules")
      .select("*")
      .eq("workspace_id", wsId)
      .eq("is_demo", isDemo),
    supabase
      .from("receipts")
      .select("id, transaction_id, file_name, storage_path")
      .eq("workspace_id", wsId),
  ]);

  const splitsByTx: Record<string, Array<{ id: string; category_id: string; amount: number; notes: string }>> = {};
  for (const s of splitsRes.data ?? []) {
    if (!splitsByTx[s.transaction_id]) splitsByTx[s.transaction_id] = [];
    splitsByTx[s.transaction_id].push({
      id: s.id,
      category_id: s.category_id,
      amount: Number(s.amount),
      notes: s.notes ?? "",
    });
  }

  const tagsByTx: Record<string, string[]> = {};
  for (const row of txTagsRes.data ?? []) {
    const tagObj = Array.isArray(row.tag) ? row.tag[0] : row.tag;
    if (tagObj?.name) {
      if (!tagsByTx[row.transaction_id]) tagsByTx[row.transaction_id] = [];
      tagsByTx[row.transaction_id].push(tagObj.name);
    }
  }

  const receiptsByTx: Record<string, Array<{ id: string; file_name: string; storage_path: string }>> = {};
  for (const r of receiptsRes.data ?? []) {
    if (!r.transaction_id) continue;
    if (!receiptsByTx[r.transaction_id]) receiptsByTx[r.transaction_id] = [];
    receiptsByTx[r.transaction_id].push({
      id: r.id,
      file_name: r.file_name,
      storage_path: r.storage_path,
    });
  }

  const transactions: Transaction[] = (txRes.data ?? []).map((t) => ({
    ...t,
    amount: Number(t.amount),
    splits: splitsByTx[t.id] ?? [],
    tags: tagsByTx[t.id] ?? [],
    receipts: receiptsByTx[t.id] ?? [],
  }));

  return {
    userId,
    profile,
    preferences,
    workspaces,
    activeWorkspace,
    isDemo,
    accounts: (accountsRes.data ?? []).map((a) => ({
      ...a,
      opening_balance: Number(a.opening_balance),
      current_balance: Number(a.current_balance),
      credit_limit: a.credit_limit !== null ? Number(a.credit_limit) : null,
    })),
    categoryGroups: groupsRes.data ?? [],
    categories: categoriesRes.data ?? [],
    allocations: (allocRes.data ?? []).map((al) => ({
      ...al,
      assigned_amount: Number(al.assigned_amount),
    })),
    targets: (targetsRes.data ?? []).map((tg) => ({
      ...tg,
      target_amount: Number(tg.target_amount),
    })),
    templates: templatesRes.data ?? [],
    transactions,
    goals: (goalsRes.data ?? []).map((g) => ({
      ...g,
      target_amount: Number(g.target_amount),
      current_amount: Number(g.current_amount),
      monthly_contribution: Number(g.monthly_contribution),
    })),
    debts: (debtsRes.data ?? []).map((d) => ({
      ...d,
      principal_amount: Number(d.principal_amount),
      outstanding_amount: Number(d.outstanding_amount),
      interest_rate: Number(d.interest_rate),
      emi_amount: Number(d.emi_amount),
    })),
    subscriptions: (subsRes.data ?? []).map((s) => ({
      ...s,
      amount: Number(s.amount),
    })),
    investments: (invRes.data ?? []).map((inv) => ({
      ...inv,
      quantity: Number(inv.quantity),
      average_buy_price: Number(inv.average_buy_price),
      current_price: Number(inv.current_price),
      invested_amount: Number(inv.invested_amount),
      current_value: Number(inv.current_value),
    })),
    reminders: (remRes.data ?? []).map((r) => ({
      ...r,
      amount: r.amount !== null ? Number(r.amount) : null,
    })),
    challenges: (chalRes.data ?? []).map((c) => ({
      ...c,
      target_amount: c.target_amount !== null ? Number(c.target_amount) : null,
    })),
    rules: rulesRes.data ?? [],
    aiStatus: {
      hasKey: Boolean(aiRes.data?.key_last4),
      keyLast4: aiRes.data?.key_last4 ?? null,
      selectedModel: aiRes.data?.selected_model ?? DEFAULT_GEMINI_MODEL,
      isEnabled: Boolean(aiRes.data?.is_enabled),
    },
  };
}
