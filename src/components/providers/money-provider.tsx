"use client";

import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  computeBudgetMonthSnapshot,
  computeCashFlowSummary,
  getCurrentMonthKey,
  type MonthlyBudgetSnapshot,
} from "@/lib/finance/budget-engine";
import {
  addMonthsToKey,
  convertCurrency,
  formatDisplayDate,
  formatMoney,
} from "@/lib/finance/currency";
import {
  computeFinancialHealthScore,
  generateDeterministicInsights,
  type FinancialHealthReport,
  type SpendingInsight,
} from "@/lib/finance/health-engine";
import type { WorkspaceBootstrapData } from "@/lib/workspace/server";
import { toast } from "sonner";

interface MoneyContextValue extends WorkspaceBootstrapData {
  activeMonthKey: string;
  setActiveMonthKey: (monthKey: string) => void;
  budgetSnapshot: MonthlyBudgetSnapshot;
  currentCashFlow: ReturnType<typeof computeCashFlowSummary>;
  previousCashFlow: ReturnType<typeof computeCashFlowSummary>;
  healthReport: FinancialHealthReport;
  insights: SpendingInsight[];
  netWorthMetrics: {
    liquidCash: number;
    budgetAccountsBalance: number;
    investmentsValue: number;
    otherAssetsValue: number;
    totalAssets: number;
    totalLiabilities: number;
    netWorth: number;
  };
  privacyMode: boolean;
  togglePrivacyMode: () => Promise<void>;
  theme: "light" | "dark";
  toggleTheme: () => Promise<void>;
  fmt: (
    amount: number,
    opts?: { compact?: boolean; showDecimals?: boolean; showSign?: boolean; currency?: string }
  ) => string;
  fmtDate: (dateStr: string) => string;
  refreshData: () => void;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  toggleDemoMode: (enable: boolean) => Promise<void>;
  quickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  canWrite: boolean;
}

const MoneyContext = createContext<MoneyContextValue | null>(null);

export function MoneyProvider({
  initialData,
  children,
}: {
  initialData: WorkspaceBootstrapData;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [activeMonthKey, setActiveMonthKey] = useState<string>(getCurrentMonthKey);
  const [privacyMode, setPrivacyMode] = useState(initialData.preferences.privacy_mode);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    initialData.preferences.theme === "dark" ? "dark" : "light"
  );
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (
        e.key.toLowerCase() === "n" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshData = useCallback(() => {
    router.refresh();
  }, [router]);

  const togglePrivacyMode = useCallback(async () => {
    const next = !privacyMode;
    setPrivacyMode(next);
    const { error } = await supabase
      .from("user_preferences")
      .update({ privacy_mode: next })
      .eq("user_id", initialData.userId);
    if (error) {
      toast.error("Failed to save privacy preference");
    }
  }, [privacyMode, supabase, initialData.userId]);

  const toggleTheme = useCallback(async () => {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    await supabase
      .from("user_preferences")
      .update({ theme: next })
      .eq("user_id", initialData.userId);
  }, [theme, supabase, initialData.userId]);

  const switchWorkspace = useCallback(
    async (workspaceId: string) => {
      document.cookie = `money_workspace_id=${workspaceId}; path=/; max-age=31536000; samesite=lax`;
      router.refresh();
      toast.success("Switched workspace");
    },
    [router]
  );

  const toggleDemoMode = useCallback(
    async (enable: boolean) => {
      const fn = enable ? "seed_demo_workspace_data" : "clear_demo_workspace_data";
      const { error } = await supabase.rpc(fn, {
        p_workspace_id: initialData.activeWorkspace.id,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(
        enable
          ? "Demo mode enabled with sample Indian household data."
          : "Demo data cleared. Switched back to your live ledger."
      );
      router.refresh();
    },
    [supabase, initialData.activeWorkspace.id, router]
  );

  const displayCurrency = initialData.preferences.currency || "INR";
  const numberFormat = initialData.preferences.number_format || "indian";
  const dateFormat = initialData.preferences.date_format || "DD/MM/YYYY";
  const rates = initialData.preferences.exchange_rates;

  const fmt = useCallback(
    (
      amount: number,
      opts?: { compact?: boolean; showDecimals?: boolean; showSign?: boolean; currency?: string }
    ) => {
      const targetCurr = opts?.currency ?? displayCurrency;
      const converted =
        targetCurr !== "INR" && opts?.currency === undefined
          ? convertCurrency(amount, "INR", targetCurr, rates)
          : amount;
      return formatMoney(converted, {
        currency: targetCurr,
        numberFormat,
        compact: opts?.compact,
        showDecimals: opts?.showDecimals,
        showSign: opts?.showSign,
        privacyMode,
      });
    },
    [displayCurrency, numberFormat, privacyMode, rates]
  );

  const fmtDate = useCallback(
    (dateStr: string) => formatDisplayDate(dateStr, dateFormat),
    [dateFormat]
  );

  const budgetSnapshot = useMemo(
    () =>
      computeBudgetMonthSnapshot({
        monthKey: activeMonthKey,
        accounts: initialData.accounts,
        categoryGroups: initialData.categoryGroups,
        categories: initialData.categories,
        allocations: initialData.allocations,
        targets: initialData.targets,
        transactions: initialData.transactions,
        currency: displayCurrency,
      }),
    [
      activeMonthKey,
      initialData.accounts,
      initialData.categoryGroups,
      initialData.categories,
      initialData.allocations,
      initialData.targets,
      initialData.transactions,
      displayCurrency,
    ]
  );

  const prevMonthKey = useMemo(() => addMonthsToKey(activeMonthKey, -1), [activeMonthKey]);

  const currentCashFlow = useMemo(
    () =>
      computeCashFlowSummary(
        initialData.transactions,
        `${activeMonthKey}-01`,
        `${activeMonthKey}-31`
      ),
    [initialData.transactions, activeMonthKey]
  );

  const previousCashFlow = useMemo(
    () =>
      computeCashFlowSummary(
        initialData.transactions,
        `${prevMonthKey}-01`,
        `${prevMonthKey}-31`
      ),
    [initialData.transactions, prevMonthKey]
  );

  const netWorthMetrics = useMemo(() => {
    const activeAccs = initialData.accounts.filter((a) => !a.is_archived);
    const liquidCash = activeAccs
      .filter((a) => ["savings", "current", "cash", "digital_wallet"].includes(a.type))
      .reduce((s, a) => s + a.current_balance, 0);
    const budgetAccountsBalance = activeAccs
      .filter((a) => a.is_budget_account)
      .reduce((s, a) => s + a.current_balance, 0);
    const investmentsPortfolio = initialData.investments
      .filter((i) => !i.is_archived)
      .reduce((s, i) => s + i.current_value, 0);
    const investmentAccountCash = activeAccs
      .filter((a) => a.type === "investment")
      .reduce((s, a) => s + Math.max(0, a.current_balance), 0);
    const investmentsValue = investmentsPortfolio + investmentAccountCash;
    const otherAssetsValue = activeAccs
      .filter((a) => ["fixed_deposit", "recurring_deposit", "other_asset"].includes(a.type))
      .reduce((s, a) => s + Math.max(0, a.current_balance), 0);

    const ccDebt = activeAccs
      .filter((a) => a.type === "credit_card" && a.current_balance < 0)
      .reduce((s, a) => s + Math.abs(a.current_balance), 0);
    const loanLiabilityFromDebts = initialData.debts
      .filter((d) => !d.is_archived)
      .reduce((s, d) => s + d.outstanding_amount, 0);
    const unlinkedLoanAccs = activeAccs
      .filter(
        (a) =>
          a.type === "loan" &&
          a.current_balance < 0 &&
          !initialData.debts.some((d) => d.account_id === a.id && !d.is_archived)
      )
      .reduce((s, a) => s + Math.abs(a.current_balance), 0);

    const totalAssets = liquidCash + investmentsValue + otherAssetsValue;
    const totalLiabilities = ccDebt + loanLiabilityFromDebts + unlinkedLoanAccs;
    const netWorth = totalAssets - totalLiabilities;

    return {
      liquidCash,
      budgetAccountsBalance,
      investmentsValue,
      otherAssetsValue,
      totalAssets,
      totalLiabilities,
      netWorth,
    };
  }, [initialData.accounts, initialData.investments, initialData.debts]);

  const healthReport = useMemo(() => {
    const m2 = addMonthsToKey(activeMonthKey, -2);
    const m3 = addMonthsToKey(activeMonthKey, -3);
    const sumExp = (mk: string) =>
      initialData.transactions
        .filter((t) => t.type === "expense" && t.transaction_date.startsWith(mk))
        .reduce((s, t) => s + t.amount, 0);
    const prevVals = [previousCashFlow.expenses, sumExp(m2), sumExp(m3)].filter((v) => v > 0);
    const avg3 =
      prevVals.length > 0
        ? prevVals.reduce((a, b) => a + b, 0) / prevVals.length
        : currentCashFlow.expenses;

    return computeFinancialHealthScore({
      accounts: initialData.accounts,
      debts: initialData.debts,
      investments: initialData.investments,
      monthlyIncome: currentCashFlow.income,
      monthlyExpenses: currentCashFlow.expenses,
      avgThreeMonthExpenses: avg3,
      budgetSnapshot,
    });
  }, [
    activeMonthKey,
    initialData.transactions,
    initialData.accounts,
    initialData.debts,
    initialData.investments,
    previousCashFlow.expenses,
    currentCashFlow.income,
    currentCashFlow.expenses,
    budgetSnapshot,
  ]);

  const insights = useMemo(
    () =>
      generateDeterministicInsights({
        transactions: initialData.transactions,
        budgetSnapshot,
        currentMonthKey: activeMonthKey,
        previousMonthKey: prevMonthKey,
      }),
    [initialData.transactions, budgetSnapshot, activeMonthKey, prevMonthKey]
  );

  const canWrite = initialData.activeWorkspace.role !== "viewer";

  return (
    <MoneyContext.Provider
      value={{
        ...initialData,
        activeMonthKey,
        setActiveMonthKey,
        budgetSnapshot,
        currentCashFlow,
        previousCashFlow,
        healthReport,
        insights,
        netWorthMetrics,
        privacyMode,
        togglePrivacyMode,
        theme,
        toggleTheme,
        fmt,
        fmtDate,
        refreshData,
        switchWorkspace,
        toggleDemoMode,
        quickAddOpen,
        setQuickAddOpen,
        commandOpen,
        setCommandOpen,
        canWrite,
      }}
    >
      {children}
    </MoneyContext.Provider>
  );
}

export function useMoney() {
  const ctx = useContext(MoneyContext);
  if (!ctx) throw new Error("useMoney must be used within MoneyProvider");
  return ctx;
}
