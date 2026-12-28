"use client";

import React, { useMemo, useState } from "react";
import { useMoney } from "@/components/providers/money-provider";
import { computeCashFlowSummary } from "@/lib/finance/budget-engine";
import { addMonthsToKey, formatMonthLabel, getFinancialYearRange } from "@/lib/finance/currency";
import { exportTransactionsToCsv } from "@/lib/finance/csv";
import { runWhatIfSimulation } from "@/lib/finance/health-engine";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import { Download, Printer, Calendar, Sliders, BarChart3 } from "lucide-react";

type ReportsTab = "analytics" | "calendar" | "whatif";

export default function ReportsPage() {
  const {
    transactions,
    categories,
    accounts,
    debts,
    subscriptions,
    reminders,
    goals,
    preferences,
    budgetSnapshot,
    netWorthMetrics,
    currentCashFlow,
    activeMonthKey,
    fmt,
    fmtDate,
  } = useMoney();

  const [tab, setTab] = useState<ReportsTab>("analytics");

  // Advanced report filters
  const fyDefault = useMemo(
    () => getFinancialYearRange(new Date(), preferences.financial_year_start_month || 4),
    [preferences.financial_year_start_month]
  );
  const [dateFrom, setDateFrom] = useState(fyDefault.startDate);
  const [dateTo, setDateTo] = useState(fyDefault.endDate);
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterAccount, setFilterAccount] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [filterMerchant, setFilterMerchant] = useState("");
  const [filterTag, setFilterTag] = useState("");

  // What-If Simulator inputs
  const [extraSavings, setExtraSavings] = useState("5000");
  const [incomeBoostPct, setIncomeBoostPct] = useState("10");
  const [bigPurchase, setBigPurchase] = useState("0");
  const [extraDebtPrepay, setExtraDebtPrepay] = useState("0");
  const [horizonMonths, setHorizonMonths] = useState("12");

  const filteredTx = useMemo(() => {
    const merchQ = filterMerchant.trim().toLowerCase();
    const tagQ = filterTag.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (dateFrom && tx.transaction_date < dateFrom) return false;
      if (dateTo && tx.transaction_date > dateTo) return false;
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (filterAccount !== "all" && tx.account_id !== filterAccount) return false;
      if (filterCategory !== "all" && tx.category_id !== filterCategory) return false;
      if (merchQ && !`${tx.merchant_name} ${tx.description}`.toLowerCase().includes(merchQ)) return false;
      if (tagQ && !(tx.tags ?? []).some((t) => t.toLowerCase().includes(tagQ))) return false;
      return true;
    });
  }, [transactions, dateFrom, dateTo, filterType, filterAccount, filterCategory, filterMerchant, filterTag]);

  const summary = useMemo(() => computeCashFlowSummary(filteredTx), [filteredTx]);

  const monthlyCashFlow = useMemo(() => {
    const keys: string[] = [];
    for (let i = -11; i <= 0; i++) keys.push(addMonthsToKey(activeMonthKey, i));
    return keys.map((mk) => {
      const cf = computeCashFlowSummary(filteredTx, `${mk}-01`, `${mk}-31`);
      return {
        month: formatMonthLabel(mk),
        income: cf.income,
        expenses: cf.expenses,
        savingsRate: cf.savingsRate,
      };
    });
  }, [filteredTx, activeMonthKey]);

  const topMerchants = useMemo(() => {
    return Object.entries(summary.byMerchant)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);
  }, [summary.byMerchant]);

  const topCategories = useMemo(() => {
    const cmap = new Map(categories.map((c) => [c.id, c.name]));
    return Object.entries(summary.byCategory)
      .map(([id, amount]) => ({ name: cmap.get(id) ?? "Other", amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [summary.byCategory, categories]);

  // Calendar events
  const calendarDays = useMemo(() => {
    const [y, m] = activeMonthKey.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const eventsByDay: Record<string, Array<{ title: string; amount: number; kind: string }>> = {};

    const addEvent = (dateStr: string, title: string, amount: number, kind: string) => {
      if (!dateStr.startsWith(activeMonthKey)) return;
      if (!eventsByDay[dateStr]) eventsByDay[dateStr] = [];
      eventsByDay[dateStr].push({ title, amount, kind });
    };

    for (const s of subscriptions) {
      if (s.status === "active") addEvent(s.next_due_date, s.name, s.amount, "Subscription");
    }
    for (const r of reminders) {
      if (!r.is_dismissed) addEvent(r.due_date, r.title, r.amount ?? 0, r.reminder_type);
    }
    for (const g of goals) {
      if (g.target_date) addEvent(g.target_date, `Goal: ${g.name}`, g.target_amount, "Goal");
    }

    const days: Array<{ date: string; day: number; events: Array<{ title: string; amount: number; kind: string }> }> = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${activeMonthKey}-${String(d).padStart(2, "0")}`;
      days.push({ date: ds, day: d, events: eventsByDay[ds] ?? [] });
    }
    return days;
  }, [activeMonthKey, subscriptions, reminders, goals]);

  const whatIfResult = useMemo(() => {
    const avgRate =
      debts.length > 0
        ? debts.reduce((s, d) => s + d.interest_rate, 0) / debts.length
        : 9;
    return runWhatIfSimulation({
      currentLiquidCash: netWorthMetrics.liquidCash,
      currentInvestments: netWorthMetrics.investmentsValue + netWorthMetrics.otherAssetsValue,
      currentDebt: netWorthMetrics.totalLiabilities,
      monthlyIncome: currentCashFlow.income || preferences.monthly_income_estimate || 60000,
      monthlyExpenses: currentCashFlow.expenses || 35000,
      extraMonthlySavings: parseFloat(extraSavings) || 0,
      incomeIncreasePct: parseFloat(incomeBoostPct) || 0,
      oneTimePurchaseAmount: parseFloat(bigPurchase) || 0,
      extraDebtPrepaymentMonthly: parseFloat(extraDebtPrepay) || 0,
      debtInterestRatePct: avgRate,
      horizonMonths: Math.min(60, Math.max(6, parseInt(horizonMonths, 10) || 12)),
    });
  }, [
    netWorthMetrics,
    currentCashFlow,
    preferences.monthly_income_estimate,
    debts,
    extraSavings,
    incomeBoostPct,
    bigPurchase,
    extraDebtPrepay,
    horizonMonths,
  ]);

  function handleExportCsv() {
    const accMap: Record<string, string> = {};
    for (const a of accounts) accMap[a.id] = a.name;
    const catMap: Record<string, string> = {};
    for (const c of categories) catMap[c.id] = c.name;
    const csv = exportTransactionsToCsv(filteredTx, accMap, catMap);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `money-report-${dateFrom}-to-${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports &amp; Planning</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Cash flow analytics, financial calendar, and non-destructive What-If simulations.
          </p>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => setTab("analytics")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === "analytics" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" /> Analytics
            </button>
            <button
              type="button"
              onClick={() => setTab("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === "calendar" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
            <button
              type="button"
              onClick={() => setTab("whatif")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === "whatif" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" /> What-If
            </button>
          </div>
          {tab === "analytics" && (
            <>
              <Button size="sm" variant="secondary" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
              <Button size="sm" variant="secondary" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
            </>
          )}
        </div>
      </div>

      {tab === "analytics" && (
        <div className="space-y-6">
          <Card className="no-print">
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
              <div>
                <Label>From</Label>
                <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div>
                <Label>To</Label>
                <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
              <div>
                <Label>Category</Label>
                <Select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                  <option value="all">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Account</Label>
                <Select value={filterAccount} onChange={(e) => setFilterAccount(e.target.value)}>
                  <option value="all">All accounts</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Type</Label>
                <Select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                  <option value="all">All types</option>
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                  <option value="refund">Refund</option>
                  <option value="transfer">Transfer</option>
                </Select>
              </div>
              <div>
                <Label>Merchant</Label>
                <Input
                  placeholder="Filter merchant"
                  value={filterMerchant}
                  onChange={(e) => setFilterMerchant(e.target.value)}
                />
              </div>
              <div>
                <Label>Tag</Label>
                <Input
                  placeholder="Filter tag"
                  value={filterTag}
                  onChange={(e) => setFilterTag(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Total Income</CardDescription>
                <CardTitle className="text-xl money-num text-[var(--accent-positive)]">
                  {fmt(summary.income)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Total Expenses</CardDescription>
                <CardTitle className="text-xl money-num">{fmt(summary.expenses)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Net Cash Flow</CardDescription>
                <CardTitle className="text-xl money-num">{fmt(summary.netSavings)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Savings Rate</CardDescription>
                <CardTitle className="text-xl money-num">{summary.savingsRate}%</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>12-Month Income, Expenses &amp; Cash Flow</CardTitle>
              <CardDescription>{fyDefault.label} &amp; rolling monthly view</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyCashFlow}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                  <Tooltip formatter={(v) => fmt(Number(v ?? 0))} />
                  <Legend />
                  <Bar dataKey="income" name="Income" fill="#15803d" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Category-wise Spending</CardTitle>
                <CardDescription>Budget vs actual in {formatMonthLabel(activeMonthKey)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 max-h-80 overflow-y-auto">
                {topCategories.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No category expenses in selected period.</p>
                ) : (
                  topCategories.map((c) => (
                    <div key={c.name} className="flex items-center justify-between text-xs border-b border-[var(--border-subtle)] pb-2">
                      <span className="font-medium">{c.name}</span>
                      <span className="money-num font-semibold">{fmt(c.amount)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Merchant-wise Spending</CardTitle>
                <CardDescription>Top merchants in selected period</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 max-h-80 overflow-y-auto">
                {topMerchants.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No merchant expenses recorded.</p>
                ) : (
                  topMerchants.map((m) => (
                    <div key={m.name} className="flex items-center justify-between text-xs border-b border-[var(--border-subtle)] pb-2">
                      <span className="font-medium">{m.name}</span>
                      <span className="money-num font-semibold">{fmt(m.amount)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Budget Performance Snapshot ({formatMonthLabel(activeMonthKey)})</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                <div className="text-[var(--text-muted)]">Assigned</div>
                <div className="text-lg font-semibold money-num mt-0.5">{fmt(budgetSnapshot.totalAssignedThisMonth)}</div>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                <div className="text-[var(--text-muted)]">Activity</div>
                <div className="text-lg font-semibold money-num mt-0.5">{fmt(budgetSnapshot.totalActivityThisMonth)}</div>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                <div className="text-[var(--text-muted)]">Overspent Total</div>
                <div className="text-lg font-semibold money-num mt-0.5 text-[var(--accent-negative)]">
                  {fmt(budgetSnapshot.overspentTotal)}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "calendar" && (
        <Card>
          <CardHeader>
            <CardTitle>Financial Calendar · {formatMonthLabel(activeMonthKey)}</CardTitle>
            <CardDescription>
              Upcoming bills, loan EMIs, salary expectations, subscription renewals, and goal milestones
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {calendarDays.map((d) => (
                <div
                  key={d.date}
                  className={`min-h-[92px] rounded-xl border p-2 text-xs ${
                    d.events.length > 0
                      ? "border-[var(--accent-positive)]/40 bg-[var(--bg-subtle)]"
                      : "border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="font-semibold text-[11px] text-[var(--text-muted)] mb-1">
                    {d.day}
                  </div>
                  <div className="space-y-1">
                    {d.events.map((ev, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-[var(--bg-surface)] px-1.5 py-1 border border-[var(--border-subtle)]"
                      >
                        <div className="font-medium truncate text-[10px]">{ev.title}</div>
                        <div className="text-[10px] money-num text-[var(--accent-positive)]">
                          {ev.amount > 0 ? fmt(ev.amount, { compact: true }) : fmtDate(d.date)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "whatif" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>What-If Scenario Controls</CardTitle>
              <CardDescription>
                Simulates future net worth without altering your real records.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Extra monthly savings (₹)</Label>
                <Input
                  type="number"
                  value={extraSavings}
                  onChange={(e) => setExtraSavings(e.target.value)}
                />
              </div>
              <div>
                <Label>Income change (%)</Label>
                <Input
                  type="number"
                  value={incomeBoostPct}
                  onChange={(e) => setIncomeBoostPct(e.target.value)}
                />
              </div>
              <div>
                <Label>One-time major purchase (e.g. ₹70,000 laptop)</Label>
                <Input
                  type="number"
                  value={bigPurchase}
                  onChange={(e) => setBigPurchase(e.target.value)}
                />
              </div>
              <div>
                <Label>Extra monthly debt prepayment (₹)</Label>
                <Input
                  type="number"
                  value={extraDebtPrepay}
                  onChange={(e) => setExtraDebtPrepay(e.target.value)}
                />
              </div>
              <div>
                <Label>Projection horizon (months)</Label>
                <Select value={horizonMonths} onChange={(e) => setHorizonMonths(e.target.value)}>
                  <option value="6">6 months</option>
                  <option value="12">12 months</option>
                  <option value="24">24 months</option>
                  <option value="36">36 months</option>
                  <option value="60">60 months</option>
                </Select>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1 text-xs">
                <div className="font-semibold">Assumptions</div>
                {whatIfResult.assumptions.map((a, i) => (
                  <p key={i} className="text-[var(--text-muted)]">
                    • {a}
                  </p>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Projected Net Worth Impact</CardTitle>
                <CardDescription>
                  Baseline vs simulated scenario over {horizonMonths} months
                </CardDescription>
              </div>
              <Badge tone={whatIfResult.netWorthDeltaEnd >= 0 ? "positive" : "negative"}>
                End delta: {fmt(whatIfResult.netWorthDeltaEnd, { showSign: true })}
              </Badge>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={whatIfResult.months}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                  <Tooltip formatter={(v) => fmt(Number(v ?? 0))} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="baselineNetWorth"
                    name="Baseline Net Worth"
                    stroke="#71717a"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="scenarioNetWorth"
                    name="What-If Net Worth"
                    stroke="#15803d"
                    strokeWidth={2.5}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
