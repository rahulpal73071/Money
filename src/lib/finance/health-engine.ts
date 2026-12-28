import { round2 } from "./currency";
import type { MonthlyBudgetSnapshot } from "./budget-engine";
import type { Account, Debt, InvestmentAsset, Transaction } from "./types";

export interface HealthPillar {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  metricDisplay: string;
  explanation: string;
}

export interface FinancialHealthReport {
  overallScore: number;
  grade: "Excellent" | "Strong" | "Fair" | "Needs Attention";
  pillars: HealthPillar[];
  disclaimer: string;
}

export function computeFinancialHealthScore(params: {
  accounts: Account[];
  debts: Debt[];
  investments: InvestmentAsset[];
  monthlyIncome: number;
  monthlyExpenses: number;
  avgThreeMonthExpenses: number;
  budgetSnapshot: MonthlyBudgetSnapshot;
}): FinancialHealthReport {
  const {
    accounts,
    debts,
    investments,
    monthlyIncome,
    monthlyExpenses,
    avgThreeMonthExpenses,
    budgetSnapshot,
  } = params;

  // 1. Savings Rate (25 pts): 30%+ savings rate => 25/25
  const savingsRatePct =
    monthlyIncome > 0 ? ((monthlyIncome - monthlyExpenses) / monthlyIncome) * 100 : 0;
  const savingsScore = Math.max(
    0,
    Math.min(25, Math.round((Math.max(0, savingsRatePct) / 30) * 25))
  );

  // 2. Budget Adherence (25 pts): penalize overspent categories & underfunded ratio
  const activeCats = Object.values(budgetSnapshot.categoryMap);
  const overspentCats = activeCats.filter((c) => c.status === "overspent").length;
  const budgetScore =
    activeCats.length === 0
      ? 15
      : Math.max(
          0,
          Math.min(
            25,
            Math.round(
              25 -
                (overspentCats / activeCats.length) * 20 -
                (budgetSnapshot.overspentTotal > 0 ? 5 : 0)
            )
          )
        );

  // 3. Emergency Fund Coverage (20 pts): liquid cash >= 6 months of essential expenses => 20/20
  const liquidCash = accounts
    .filter((a) => !a.is_archived && ["savings", "current", "cash", "digital_wallet"].includes(a.type))
    .reduce((sum, a) => sum + Number(a.current_balance), 0);
  const monthlyBurn = Math.max(1, avgThreeMonthExpenses || monthlyExpenses || 25000);
  const emergencyMonths = liquidCash / monthlyBurn;
  const emergencyScore = Math.max(0, Math.min(20, Math.round((emergencyMonths / 6) * 20)));

  // 4. Debt Burden (15 pts): EMI-to-income ratio <= 15% => 15/15, >= 50% => 0
  const totalMonthlyEmi = debts
    .filter((d) => !d.is_archived && d.outstanding_amount > 0)
    .reduce((sum, d) => sum + Number(d.emi_amount), 0);
  const emiRatio = monthlyIncome > 0 ? (totalMonthlyEmi / monthlyIncome) * 100 : totalMonthlyEmi > 0 ? 50 : 0;
  const debtScore =
    totalMonthlyEmi === 0
      ? 15
      : Math.max(0, Math.min(15, Math.round(15 - Math.max(0, emiRatio - 10) * 0.4)));

  // 5. Spending Consistency & Asset Buffer (15 pts)
  const totalInvestments = investments
    .filter((i) => !i.is_archived)
    .reduce((sum, i) => sum + Number(i.current_value), 0);
  const varianceRatio =
    avgThreeMonthExpenses > 0
      ? Math.abs(monthlyExpenses - avgThreeMonthExpenses) / avgThreeMonthExpenses
      : 0;
  const consistencyBase = Math.max(0, Math.round(10 * (1 - Math.min(1, varianceRatio))));
  const investmentBonus = totalInvestments > 0 ? 5 : 2;
  const consistencyScore = Math.min(15, consistencyBase + investmentBonus);

  const overallScore =
    savingsScore + budgetScore + emergencyScore + debtScore + consistencyScore;

  const grade =
    overallScore >= 82
      ? "Excellent"
      : overallScore >= 65
        ? "Strong"
        : overallScore >= 45
          ? "Fair"
          : "Needs Attention";

  return {
    overallScore,
    grade,
    pillars: [
      {
        key: "savings_rate",
        label: "Savings Rate",
        score: savingsScore,
        maxScore: 25,
        metricDisplay: `${round2(savingsRatePct)}%`,
        explanation: "Full 25 pts at ≥30% monthly net savings rate.",
      },
      {
        key: "budget_adherence",
        label: "Budget Adherence",
        score: budgetScore,
        maxScore: 25,
        metricDisplay: overspentCats === 0 ? "On track" : `${overspentCats} overspent`,
        explanation: "Based on staying within assigned category limits.",
      },
      {
        key: "emergency_fund",
        label: "Emergency Coverage",
        score: emergencyScore,
        maxScore: 20,
        metricDisplay: `${round2(emergencyMonths)} mo`,
        explanation: "Liquid bank/cash reserves divided by average monthly expenses (target: 6 months).",
      },
      {
        key: "debt_burden",
        label: "Debt Burden",
        score: debtScore,
        maxScore: 15,
        metricDisplay: `${round2(emiRatio)}% EMI/Income`,
        explanation: "Total monthly debt EMIs relative to monthly income (lower is healthier).",
      },
      {
        key: "consistency",
        label: "Consistency & Investing",
        score: consistencyScore,
        maxScore: 15,
        metricDisplay: `${round2(varianceRatio * 100)}% variance`,
        explanation: "Tracks expense stability vs 3-month baseline plus active investing.",
      },
    ],
    disclaimer:
      "Personal financial wellness indicator calculated solely from your Money ledger. Not an official credit bureau score.",
  };
}

export interface WhatIfScenarioResult {
  months: Array<{
    monthIndex: number;
    label: string;
    baselineNetWorth: number;
    scenarioNetWorth: number;
    difference: number;
  }>;
  netWorthDeltaEnd: number;
  monthlyFreeCashDelta: number;
  assumptions: string[];
}

export function runWhatIfSimulation(params: {
  currentLiquidCash: number;
  currentInvestments: number;
  currentDebt: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  extraMonthlySavings: number;
  incomeIncreasePct: number;
  oneTimePurchaseAmount: number;
  extraDebtPrepaymentMonthly: number;
  debtInterestRatePct: number;
  horizonMonths?: number;
}): WhatIfScenarioResult {
  const {
    currentLiquidCash,
    currentInvestments,
    currentDebt,
    monthlyIncome,
    monthlyExpenses,
    extraMonthlySavings,
    incomeIncreasePct,
    oneTimePurchaseAmount,
    extraDebtPrepaymentMonthly,
    debtInterestRatePct,
    horizonMonths = 12,
  } = params;

  const baseMonthlySurplus = monthlyIncome - monthlyExpenses;
  const newMonthlyIncome = monthlyIncome * (1 + incomeIncreasePct / 100);
  const scenarioMonthlySurplus =
    newMonthlyIncome - monthlyExpenses + extraMonthlySavings;

  let baseCash = currentLiquidCash + currentInvestments - currentDebt;
  let scenCash =
    currentLiquidCash -
    oneTimePurchaseAmount +
    currentInvestments -
    currentDebt;
  let remainingDebt = Math.max(0, currentDebt);

  const months: WhatIfScenarioResult["months"] = [];
  const now = new Date();

  for (let i = 1; i <= horizonMonths; i++) {
    baseCash += baseMonthlySurplus;
    // Extra debt prepayment saves monthly interest
    let interestSavedThisMonth = 0;
    if (remainingDebt > 0 && extraDebtPrepaymentMonthly > 0) {
      const prepay = Math.min(remainingDebt, extraDebtPrepaymentMonthly);
      remainingDebt -= prepay;
      interestSavedThisMonth = (prepay * (debtInterestRatePct / 100)) / 12;
    }

    scenCash += scenarioMonthlySurplus + interestSavedThisMonth;
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const label = d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

    months.push({
      monthIndex: i,
      label,
      baselineNetWorth: round2(baseCash),
      scenarioNetWorth: round2(scenCash),
      difference: round2(scenCash - baseCash),
    });
  }

  const last = months[months.length - 1];
  return {
    months,
    netWorthDeltaEnd: last ? last.difference : 0,
    monthlyFreeCashDelta: round2(scenarioMonthlySurplus - baseMonthlySurplus),
    assumptions: [
      `Projects linear monthly savings over ${horizonMonths} months without assuming volatile market returns.`,
      "One-time purchase is deducted in Month 1 from liquid cash.",
      "Does not modify any saved accounts, budgets, or transactions.",
    ],
  };
}

export interface SpendingInsight {
  id: string;
  severity: "info" | "warning" | "positive";
  title: string;
  detail: string;
}

/**
 * Deterministic Spending Intelligence engine that works offline / without AI key.
 */
export function generateDeterministicInsights(params: {
  transactions: Transaction[];
  budgetSnapshot: MonthlyBudgetSnapshot;
  currentMonthKey: string;
  previousMonthKey: string;
}): SpendingInsight[] {
  const { transactions, budgetSnapshot, currentMonthKey, previousMonthKey } = params;
  const insights: SpendingInsight[] = [];

  // 1. Overspent categories
  const overspent = Object.values(budgetSnapshot.categoryMap).filter(
    (c) => c.status === "overspent"
  );
  if (overspent.length > 0) {
    insights.push({
      id: "overspent",
      severity: "warning",
      title: `${overspent.length} overspent categor${overspent.length === 1 ? "y" : "ies"}`,
      detail: `${overspent.map((o) => o.category.name).slice(0, 3).join(", ")} exceeded assigned budget this month.`,
    });
  }

  // 2. Underfunded targets
  if (budgetSnapshot.underfundedTotal > 0) {
    insights.push({
      id: "underfunded",
      severity: "info",
      title: "Budget targets need funding",
      detail: `₹${Math.round(budgetSnapshot.underfundedTotal).toLocaleString("en-IN")} more needed to satisfy all monthly targets.`,
    });
  }

  // 3. Repeated discretionary merchant frequency
  const merchantCounts: Record<string, { count: number; total: number }> = {};
  for (const tx of transactions) {
    if (tx.type !== "expense" || !tx.transaction_date.startsWith(currentMonthKey)) continue;
    const key = tx.merchant_name || tx.description;
    if (!key) continue;
    if (!merchantCounts[key]) merchantCounts[key] = { count: 0, total: 0 };
    merchantCounts[key].count++;
    merchantCounts[key].total += Number(tx.amount);
  }
  const frequent = Object.entries(merchantCounts)
    .filter(([, v]) => v.count >= 4)
    .sort((a, b) => b[1].total - a[1].total)[0];
  if (frequent) {
    insights.push({
      id: "frequent_merchant",
      severity: "info",
      title: `Frequent spend at ${frequent[0]}`,
      detail: `${frequent[1].count} transactions totaling ₹${Math.round(frequent[1].total).toLocaleString("en-IN")} this month.`,
    });
  }

  // 4. Month-over-month spending comparison
  const sumExp = (mk: string) =>
    transactions
      .filter((t) => t.type === "expense" && t.transaction_date.startsWith(mk))
      .reduce((s, t) => s + Number(t.amount), 0);
  const currExp = sumExp(currentMonthKey);
  const prevExp = sumExp(previousMonthKey);
  if (prevExp > 0 && currExp > prevExp * 1.15) {
    const pct = Math.round(((currExp - prevExp) / prevExp) * 100);
    insights.push({
      id: "mom_spike",
      severity: "warning",
      title: `Spending up ${pct}% vs last month`,
      detail: `Current month expenses (₹${Math.round(currExp).toLocaleString("en-IN")}) are higher than last month (₹${Math.round(prevExp).toLocaleString("en-IN")}).`,
    });
  } else if (prevExp > 0 && currExp > 0 && currExp <= prevExp * 0.9) {
    insights.push({
      id: "mom_save",
      severity: "positive",
      title: "Lower spending pace than last month",
      detail: `You've spent less so far this month compared to ₹${Math.round(prevExp).toLocaleString("en-IN")} last month.`,
    });
  }

  return insights;
}
