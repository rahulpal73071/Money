"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { computeCashFlowSummary } from "@/lib/finance/budget-engine";
import { addMonthsToKey, formatMonthLabel, getFinancialYearRange } from "@/lib/finance/currency";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
  Sparkles,
  CalendarClock,
  Target,
  AlertCircle,
  CheckCircle2,
  Plus,
} from "lucide-react";
import { toast } from "sonner";

type DatePreset =
  | "this_week"
  | "this_month"
  | "last_month"
  | "last_3_months"
  | "last_6_months"
  | "this_year"
  | "custom";

const WIDGET_LABELS: Record<string, string> = {
  net_worth: "Net Worth & Cash Breakdown",
  income_expense_chart: "Income vs Expenses Chart",
  spending_trend: "Monthly Spending Trend",
  category_breakdown: "Category-wise Expense Breakdown",
  recent_transactions: "Recent Transactions",
  upcoming_bills: "Upcoming Bills & Subscriptions",
  goal_progress: "Goal Progress",
  budget_health: "Budget Health & Score",
  financial_insights: "Financial Insights",
};

const ALL_WIDGET_KEYS = Object.keys(WIDGET_LABELS);

export default function OverviewPage() {
  const {
    userId,
    preferences,
    transactions,
    categories,
    accounts,
    goals,
    subscriptions,
    reminders,
    budgetSnapshot,
    healthReport,
    insights,
    netWorthMetrics,
    activeMonthKey,
    fmt,
    fmtDate,
    setQuickAddOpen,
    refreshData,
  } = useMoney();

  const [preset, setPreset] = useState<DatePreset>("this_month");
  const [customStart, setCustomStart] = useState(() => `${activeMonthKey}-01`);
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const initialWidgets = useMemo(() => {
    const saved = preferences.dashboard_layout?.widgets ?? ALL_WIDGET_KEYS;
    return saved.filter((w) => ALL_WIDGET_KEYS.includes(w));
  }, [preferences.dashboard_layout]);

  const [visibleWidgets, setVisibleWidgets] = useState<string[]>(initialWidgets);

  const dateRange = useMemo(() => {
    const now = new Date();
    const toIso = (d: Date) => d.toISOString().slice(0, 10);
    if (preset === "this_week") {
      const day = now.getDay();
      const start = new Date(now);
      start.setDate(now.getDate() - (day === 0 ? 6 : day - 1));
      return { start: toIso(start), end: toIso(now), label: "This week" };
    }
    if (preset === "last_month") {
      const prev = addMonthsToKey(activeMonthKey, -1);
      return { start: `${prev}-01`, end: `${prev}-31`, label: formatMonthLabel(prev) };
    }
    if (preset === "last_3_months") {
      const s = addMonthsToKey(activeMonthKey, -2);
      return { start: `${s}-01`, end: `${activeMonthKey}-31`, label: "Last 3 months" };
    }
    if (preset === "last_6_months") {
      const s = addMonthsToKey(activeMonthKey, -5);
      return { start: `${s}-01`, end: `${activeMonthKey}-31`, label: "Last 6 months" };
    }
    if (preset === "this_year") {
      const fy = getFinancialYearRange(now, preferences.financial_year_start_month || 4);
      return { start: fy.startDate, end: fy.endDate, label: fy.label };
    }
    if (preset === "custom") {
      return { start: customStart, end: customEnd, label: "Custom range" };
    }
    return {
      start: `${activeMonthKey}-01`,
      end: `${activeMonthKey}-31`,
      label: formatMonthLabel(activeMonthKey),
    };
  }, [preset, activeMonthKey, customStart, customEnd, preferences.financial_year_start_month]);

  const periodCashFlow = useMemo(
    () => computeCashFlowSummary(transactions, dateRange.start, dateRange.end),
    [transactions, dateRange]
  );

  // 6-month trend series for charts
  const monthlySeries = useMemo(() => {
    const keys: string[] = [];
    for (let i = -5; i <= 0; i++) keys.push(addMonthsToKey(activeMonthKey, i));
    return keys.map((mk) => {
      const cf = computeCashFlowSummary(transactions, `${mk}-01`, `${mk}-31`);
      return {
        month: formatMonthLabel(mk).split(" ")[0],
        income: cf.income,
        expenses: cf.expenses,
        savings: Math.max(0, cf.netSavings),
      };
    });
  }, [transactions, activeMonthKey]);

  const categoryBreakdown = useMemo(() => {
    const catMap = new Map(categories.map((c) => [c.id, c]));
    return Object.entries(periodCashFlow.byCategory)
      .map(([id, value]) => {
        const cat = catMap.get(id);
        return {
          name: cat?.name ?? "Other",
          value,
          color: cat?.color ?? "#64748b",
        };
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
  }, [periodCashFlow.byCategory, categories]);

  const upcomingBills = useMemo(() => {
    const items: Array<{ id: string; title: string; due: string; amount: number; kind: string }> = [];
    for (const s of subscriptions) {
      if (s.status === "active") {
        items.push({ id: s.id, title: s.name, due: s.next_due_date, amount: s.amount, kind: "Subscription" });
      }
    }
    for (const r of reminders) {
      if (!r.is_completed && !r.is_dismissed) {
        items.push({
          id: r.id,
          title: r.title,
          due: r.due_date,
          amount: r.amount ?? 0,
          kind: r.reminder_type,
        });
      }
    }
    return items.sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  }, [subscriptions, reminders]);

  async function saveWidgetLayout(nextWidgets: string[]) {
    setVisibleWidgets(nextWidgets);
    const supabase = createClient();
    const { error } = await supabase
      .from("user_preferences")
      .update({ dashboard_layout: { widgets: nextWidgets } })
      .eq("user_id", userId);
    if (error) toast.error(error.message);
    else refreshData();
  }

  function moveWidget(key: string, dir: -1 | 1) {
    const idx = visibleWidgets.indexOf(key);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= visibleWidgets.length) return;
    const next = [...visibleWidgets];
    [next[idx], next[swap]] = [next[swap], next[idx]];
    void saveWidgetLayout(next);
  }

  function toggleWidget(key: string) {
    const next = visibleWidgets.includes(key)
      ? visibleWidgets.filter((w) => w !== key)
      : [...visibleWidgets, key];
    void saveWidgetLayout(next);
  }

  const isShown = (key: string) => visibleWidgets.includes(key);

  const renderWidget = (key: string) => {
    if (key === "net_worth") {
      return (
        <Card key={key} className="col-span-full">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Wealth Position Breakdown</CardTitle>
                <CardDescription>
                  Clear separation of spendable cash, investments, and liabilities
                </CardDescription>
              </div>
              <Badge tone={netWorthMetrics.netWorth >= 0 ? "positive" : "negative"}>
                Net Worth: {fmt(netWorthMetrics.netWorth)}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
              <div className="text-xs text-[var(--text-muted)]">Liquid Cash &amp; Bank</div>
              <div className="text-lg font-semibold money-num mt-0.5 text-[var(--accent-positive)]">
                {fmt(netWorthMetrics.liquidCash)}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
              <div className="text-xs text-[var(--text-muted)]">Investments &amp; FDs</div>
              <div className="text-lg font-semibold money-num mt-0.5">
                {fmt(netWorthMetrics.investmentsValue + netWorthMetrics.otherAssetsValue)}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
              <div className="text-xs text-[var(--text-muted)]">Total Liabilities</div>
              <div className="text-lg font-semibold money-num mt-0.5 text-[var(--accent-negative)]">
                {fmt(netWorthMetrics.totalLiabilities)}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
              <div className="text-xs text-[var(--text-muted)]">Savings Rate ({dateRange.label})</div>
              <div className="text-lg font-semibold money-num mt-0.5">
                {periodCashFlow.savingsRate}%
              </div>
            </div>
          </CardContent>
        </Card>
      );
    }

    if (key === "income_expense_chart") {
      return (
        <Card key={key} className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Income vs Expenses</CardTitle>
            <CardDescription>6-month cash flow comparison (transfers excluded)</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => fmt(Number(v ?? 0))}
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="income" name="Income" fill="#15803d" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      );
    }

    if (key === "spending_trend") {
      return (
        <Card key={key} className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Monthly Spending &amp; Savings Trend</CardTitle>
            <CardDescription>Rolling 6-month trajectory</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => fmt(Number(v ?? 0))}
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#b91c1c" fill="#b91c1c" fillOpacity={0.12} strokeWidth={2} />
                <Area type="monotone" dataKey="savings" name="Net Savings" stroke="#15803d" fill="#15803d" fillOpacity={0.15} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      );
    }

    if (key === "category_breakdown") {
      return (
        <Card key={key} className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Category Expense Breakdown</CardTitle>
            <CardDescription>{dateRange.label}</CardDescription>
          </CardHeader>
          <CardContent>
            {categoryBreakdown.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                No expenses recorded for {dateRange.label.toLowerCase()}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryBreakdown}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={45}
                        outerRadius={72}
                        paddingAngle={3}
                      >
                        {categoryBreakdown.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => fmt(Number(v ?? 0))} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {categoryBreakdown.map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate">{item.name}</span>
                      </div>
                      <span className="money-num font-medium">{fmt(item.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    if (key === "recent_transactions") {
      return (
        <Card key={key} className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>Latest activity across your accounts</CardDescription>
            </div>
            <Link href="/transactions" className="text-xs font-medium text-[var(--accent-positive)] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {transactions.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-xs text-[var(--text-muted)]">No transactions yet.</p>
                <Button size="sm" variant="secondary" onClick={() => setQuickAddOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Record first transaction
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {transactions.slice(0, 6).map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {tx.merchant_name || tx.description}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {fmtDate(tx.transaction_date)} · {tx.type}
                      </div>
                    </div>
                    <span
                      className={`font-semibold money-num ${
                        tx.type === "income" || tx.type === "refund"
                          ? "text-[var(--accent-positive)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {fmt(
                        tx.type === "expense"
                          ? -tx.amount
                          : tx.amount,
                        { showSign: tx.type !== "transfer" }
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    if (key === "budget_health") {
      return (
        <Card key={key} className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--accent-positive)]" />
                Financial Health Score
              </CardTitle>
              <CardDescription>{healthReport.disclaimer}</CardDescription>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold money-num">{healthReport.overallScore}/100</div>
              <Badge tone={healthReport.overallScore >= 65 ? "positive" : "warning"}>
                {healthReport.grade}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {healthReport.pillars.map((p) => (
              <div key={p.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">{p.label}</span>
                  <span className="money-num text-[var(--text-secondary)]">
                    {p.metricDisplay} · {p.score}/{p.maxScore}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-positive)]"
                    style={{ width: `${(p.score / p.maxScore) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      );
    }

    if (key === "financial_insights") {
      return (
        <Card key={key} className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-positive)]" />
                Spending Intelligence
              </CardTitle>
              <CardDescription>Live rule-based insights from your ledger</CardDescription>
            </div>
            <Link href="/assistant" className="text-xs font-medium text-[var(--accent-positive)] hover:underline">
              Ask AI
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {insights.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4">
                Your spending and budget pace look steady. Add more transactions to uncover trends.
              </p>
            ) : (
              insights.map((ins) => (
                <div
                  key={ins.id}
                  className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs"
                >
                  {ins.severity === "warning" ? (
                    <AlertCircle className="h-4 w-4 text-[var(--accent-negative)] shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent-positive)] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-medium">{ins.title}</div>
                    <div className="text-[var(--text-muted)] mt-0.5">{ins.detail}</div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      );
    }

    if (key === "upcoming_bills") {
      return (
        <Card key={key} className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4" />
                Upcoming Bills &amp; Renewals
              </CardTitle>
              <CardDescription>Subscriptions, EMIs &amp; reminders</CardDescription>
            </div>
            <Link href="/subscriptions" className="text-xs font-medium text-[var(--accent-positive)] hover:underline">
              Manage
            </Link>
          </CardHeader>
          <CardContent>
            {upcomingBills.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No upcoming bills or renewals scheduled.
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingBills.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium">{b.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Due {fmtDate(b.due)} · {b.kind}
                      </div>
                    </div>
                    <span className="font-semibold money-num">{fmt(b.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    if (key === "goal_progress") {
      return (
        <Card key={key} className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-4 w-4 text-[var(--accent-positive)]" />
                Goal Progress
              </CardTitle>
              <CardDescription>Savings targets you are funding</CardDescription>
            </div>
            <Link href="/goals" className="text-xs font-medium text-[var(--accent-positive)] hover:underline">
              All goals
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {goals.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No savings goals yet. Create an Emergency Fund or travel goal.
              </p>
            ) : (
              goals.slice(0, 4).map((g) => {
                const pct = Math.min(100, Math.round((g.current_amount / g.target_amount) * 100));
                return (
                  <div key={g.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{g.name}</span>
                      <span className="money-num text-[var(--text-secondary)]">
                        {fmt(g.current_amount)} / {fmt(g.target_amount)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: g.color || "#15803d" }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      );
    }

    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Instant financial clarity · {accounts.length} account{accounts.length === 1 ? "" : "s"} active
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DatePreset)}
            className="h-9 w-40 text-xs"
            aria-label="Date range filter"
          >
            <option value="this_week">This week</option>
            <option value="this_month">This month</option>
            <option value="last_month">Last month</option>
            <option value="last_3_months">Last 3 months</option>
            <option value="last_6_months">Last 6 months</option>
            <option value="this_year">This financial year</option>
            <option value="custom">Custom range</option>
          </Select>

          {preset === "custom" && (
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 w-36 text-xs"
              />
            </div>
          )}

          <Button size="sm" variant="secondary" onClick={() => setCustomizeOpen(true)}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Customize
          </Button>
        </div>
      </div>

      {/* 6 Top Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription>Total Net Worth</CardDescription>
            <CardTitle className="text-lg money-num">
              {fmt(netWorthMetrics.netWorth, { compact: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-[var(--text-muted)]">
            Assets minus debt
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription>Account Balance</CardDescription>
            <CardTitle className="text-lg money-num">
              {fmt(netWorthMetrics.budgetAccountsBalance, { compact: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-[var(--text-muted)]">
            On-budget accounts
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription>Income ({dateRange.label})</CardDescription>
            <CardTitle className="text-lg money-num text-[var(--accent-positive)]">
              {fmt(periodCashFlow.income, { compact: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-[var(--text-muted)]">
            Excludes transfers
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription>Expenses ({dateRange.label})</CardDescription>
            <CardTitle className="text-lg money-num">
              {fmt(periodCashFlow.expenses, { compact: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-[var(--text-muted)]">
            Net of refunds
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription>Savings ({dateRange.label})</CardDescription>
            <CardTitle
              className={`text-lg money-num ${
                periodCashFlow.netSavings >= 0
                  ? "text-[var(--accent-positive)]"
                  : "text-[var(--accent-negative)]"
              }`}
            >
              {fmt(periodCashFlow.netSavings, { compact: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-[var(--text-muted)]">
            Rate: {periodCashFlow.savingsRate}%
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription>Budget Remaining</CardDescription>
            <CardTitle className="text-lg money-num">
              {fmt(budgetSnapshot.totalAvailableAcrossCategories, { compact: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-[var(--text-muted)]">
            Ready: {fmt(budgetSnapshot.readyToAssign, { compact: true })}
          </CardContent>
        </Card>
      </div>

      {/* Customizable Widget Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {visibleWidgets.filter((k) => isShown(k)).map((key) => renderWidget(key))}
      </div>

      {/* Customize Dashboard Modal */}
      <Modal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize dashboard widgets"
        description="Show, hide, or reorder widgets on your Overview."
      >
        <div className="space-y-2">
          {ALL_WIDGET_KEYS.map((key) => {
            const shown = visibleWidgets.includes(key);
            return (
              <div
                key={key}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
              >
                <label className="flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={shown}
                    onChange={() => toggleWidget(key)}
                  />
                  {WIDGET_LABELS[key]}
                </label>
                {shown && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveWidget(key, -1)}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(key, 1)}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
