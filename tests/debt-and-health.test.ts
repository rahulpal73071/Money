import { describe, expect, it } from "vitest";
import {
  buildAmortizationSchedule,
  calculateEmi,
  compareEarlyRepayment,
  simulateDebtPayoff,
} from "@/lib/finance/debt-engine";
import { runWhatIfSimulation } from "@/lib/finance/health-engine";
import type { Debt } from "@/lib/finance/types";

describe("Debt & Loan Engine", () => {
  it("computes standard reducing-balance EMI and closes loan to ₹0", () => {
    const emi = calculateEmi(500000, 9.0, 60);
    expect(emi).toBeGreaterThan(10300);
    expect(emi).toBeLessThan(10450);

    const schedule = buildAmortizationSchedule({
      principal: 500000,
      annualRatePct: 9.0,
      tenureMonths: 60,
    });
    expect(schedule.totalMonths).toBe(60);
    const totalPrincipalPaid = schedule.schedule.reduce((s, r) => s + r.principal, 0);
    expect(Math.round(totalPrincipalPaid)).toBe(500000);
    expect(schedule.schedule[schedule.schedule.length - 1].closingBalance).toBe(0);
  });

  it("handles 0% interest loans cleanly", () => {
    expect(calculateEmi(12000, 0, 12)).toBe(1000);
  });

  it("shows exact interest and months saved with extra monthly payments", () => {
    const cmp = compareEarlyRepayment({
      principal: 600000,
      annualRatePct: 10,
      tenureMonths: 60,
      extraMonthly: 5000,
    });
    expect(cmp.monthsSaved).toBeGreaterThan(15);
    expect(cmp.interestSaved).toBeGreaterThan(40000);
  });

  it("Avalanche saves at least as much interest as Snowball on differing APRs", () => {
    const debts: Debt[] = [
      {
        id: "d1",
        workspace_id: "w1",
        account_id: null,
        name: "Low APR Small Loan",
        debt_type: "borrowed",
        lender: "Friend",
        principal_amount: 50000,
        outstanding_amount: 40000,
        interest_rate: 5,
        emi_amount: 3000,
        remaining_tenure_months: 15,
        start_date: "2026-01-01",
        end_date: null,
        custom_priority: 1,
        notes: "",
        is_archived: false,
        is_demo: false,
      },
      {
        id: "d2",
        workspace_id: "w1",
        account_id: null,
        name: "High APR Credit Card",
        debt_type: "credit_card",
        lender: "HDFC",
        principal_amount: 100000,
        outstanding_amount: 90000,
        interest_rate: 24,
        emi_amount: 5000,
        remaining_tenure_months: 24,
        start_date: "2026-01-01",
        end_date: null,
        custom_priority: 2,
        notes: "",
        is_archived: false,
        is_demo: false,
      },
    ];

    const snowball = simulateDebtPayoff(debts, "snowball", 4000);
    const avalanche = simulateDebtPayoff(debts, "avalanche", 4000);
    expect(avalanche.totalInterestPaid).toBeLessThanOrEqual(snowball.totalInterestPaid);
    expect(avalanche.payoffOrder[0].debtId).toBe("d2");
    expect(snowball.payoffOrder[0].debtId).toBe("d1");
  });

  it("projects What-If savings scenarios accurately over 12 months", () => {
    const res = runWhatIfSimulation({
      currentLiquidCash: 100000,
      currentInvestments: 200000,
      currentDebt: 0,
      monthlyIncome: 80000,
      monthlyExpenses: 50000,
      extraMonthlySavings: 5000,
      incomeIncreasePct: 10,
      oneTimePurchaseAmount: 70000,
      extraDebtPrepaymentMonthly: 0,
      debtInterestRatePct: 0,
      horizonMonths: 12,
    });
    // Each month adds +8000 (10% income) + 5000 extra savings = +13000/mo -> +156000 minus 70000 laptop = +86000 delta
    expect(res.netWorthDeltaEnd).toBe(86000);
  });
});
