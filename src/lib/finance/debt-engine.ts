import Decimal from "decimal.js";
import { round2, toDecimal } from "./currency";
import type { Debt } from "./types";

export interface AmortizationRow {
  month: number;
  openingBalance: number;
  emi: number;
  extraPayment: number;
  interest: number;
  principal: number;
  closingBalance: number;
  cumulativeInterest: number;
}

export interface AmortizationSummary {
  monthlyEmi: number;
  totalMonths: number;
  totalInterest: number;
  totalPaid: number;
  schedule: AmortizationRow[];
}

export type PayoffStrategy = "snowball" | "avalanche" | "custom";

export interface MultiDebtSimulationResult {
  strategy: PayoffStrategy;
  monthsToDebtFree: number;
  totalInterestPaid: number;
  interestSavedVsMinimum: number;
  monthsSavedVsMinimum: number;
  payoffOrder: Array<{
    debtId: string;
    name: string;
    payoffMonth: number;
    totalInterestPaid: number;
  }>;
  timeline: Array<{
    month: number;
    totalRemaining: number;
    totalInterestCumulative: number;
  }>;
  assumptions: string[];
}

/**
 * Exact standard reducing-balance EMI formula:
 * EMI = P * r * (1+r)^n / ((1+r)^n - 1)
 */
export function calculateEmi(
  principal: number,
  annualRatePct: number,
  tenureMonths: number
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  const p = toDecimal(principal);
  if (annualRatePct <= 0) {
    return round2(p.div(tenureMonths));
  }
  const r = toDecimal(annualRatePct).div(1200); // monthly decimal rate
  const onePlusR = r.plus(1);
  const pow = onePlusR.pow(tenureMonths);
  const emi = p.times(r).times(pow).div(pow.minus(1));
  return round2(emi);
}

/**
 * Builds a complete month-by-month loan amortization schedule with optional
 * extra monthly payments or one-time prepayment.
 */
export function buildAmortizationSchedule(params: {
  principal: number;
  annualRatePct: number;
  tenureMonths: number;
  emiOverride?: number;
  extraMonthly?: number;
  lumpSumPrepayment?: number;
  lumpSumAtMonth?: number;
}): AmortizationSummary {
  const {
    principal,
    annualRatePct,
    tenureMonths,
    emiOverride,
    extraMonthly = 0,
    lumpSumPrepayment = 0,
    lumpSumAtMonth = 1,
  } = params;

  if (principal <= 0) {
    return {
      monthlyEmi: 0,
      totalMonths: 0,
      totalInterest: 0,
      totalPaid: 0,
      schedule: [],
    };
  }

  const baseEmi =
    emiOverride && emiOverride > 0
      ? toDecimal(emiOverride)
      : toDecimal(calculateEmi(principal, annualRatePct, Math.max(1, tenureMonths)));

  const monthlyRate = toDecimal(annualRatePct).div(1200);
  const extraDec = toDecimal(extraMonthly);

  let balance = toDecimal(principal);
  let cumulativeInterest = new Decimal(0);
  let totalPaid = new Decimal(0);
  const schedule: AmortizationRow[] = [];

  // Safety cap at 600 months (50 years) to avoid infinite loops if EMI <= monthly interest
  for (let m = 1; m <= 600 && balance.greaterThan(0.01); m++) {
    const opening = balance;
    const interest = opening.times(monthlyRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    let scheduledPayment = Decimal.min(opening.plus(interest), baseEmi);

    if (scheduledPayment.lessThanOrEqualTo(interest) && extraDec.isZero() && !(m === lumpSumAtMonth && lumpSumPrepayment > 0)) {
      // Negative amortization guard: bump minimum payment above interest
      scheduledPayment = Decimal.min(opening.plus(interest), interest.plus(100));
    }

    const lump = m === lumpSumAtMonth ? toDecimal(lumpSumPrepayment) : new Decimal(0);
    const totalExtra = extraDec.plus(lump);
    const maxPayable = opening.plus(interest);
    const actualTotalPayment = Decimal.min(maxPayable, scheduledPayment.plus(totalExtra));
    const principalPaid = Decimal.max(0, actualTotalPayment.minus(interest));
    const appliedExtra = Decimal.max(0, actualTotalPayment.minus(scheduledPayment));
    const closing = Decimal.max(0, opening.minus(principalPaid));

    cumulativeInterest = cumulativeInterest.plus(interest);
    totalPaid = totalPaid.plus(actualTotalPayment);

    schedule.push({
      month: m,
      openingBalance: round2(opening),
      emi: round2(Decimal.min(scheduledPayment, actualTotalPayment)),
      extraPayment: round2(appliedExtra),
      interest: round2(interest),
      principal: round2(principalPaid),
      closingBalance: round2(closing),
      cumulativeInterest: round2(cumulativeInterest),
    });

    balance = closing;
  }

  return {
    monthlyEmi: round2(baseEmi),
    totalMonths: schedule.length,
    totalInterest: round2(cumulativeInterest),
    totalPaid: round2(totalPaid),
    schedule,
  };
}

/**
 * Compares baseline repayment against accelerated repayment.
 */
export function compareEarlyRepayment(params: {
  principal: number;
  annualRatePct: number;
  tenureMonths: number;
  emiOverride?: number;
  extraMonthly: number;
  lumpSumPrepayment?: number;
}) {
  const baseline = buildAmortizationSchedule({
    principal: params.principal,
    annualRatePct: params.annualRatePct,
    tenureMonths: params.tenureMonths,
    emiOverride: params.emiOverride,
  });

  const accelerated = buildAmortizationSchedule({
    principal: params.principal,
    annualRatePct: params.annualRatePct,
    tenureMonths: params.tenureMonths,
    emiOverride: params.emiOverride,
    extraMonthly: params.extraMonthly,
    lumpSumPrepayment: params.lumpSumPrepayment,
    lumpSumAtMonth: 1,
  });

  return {
    baseline,
    accelerated,
    monthsSaved: Math.max(0, baseline.totalMonths - accelerated.totalMonths),
    interestSaved: round2(
      Math.max(0, baseline.totalInterest - accelerated.totalInterest)
    ),
  };
}

/**
 * Simulates multi-debt payoff across Snowball, Avalanche, and Custom Priority.
 */
export function simulateDebtPayoff(
  debts: Debt[],
  strategy: PayoffStrategy,
  extraMonthlyBudget: number = 0
): MultiDebtSimulationResult {
  const active = debts.filter((d) => !d.is_archived && d.outstanding_amount > 0);
  if (active.length === 0) {
    return {
      strategy,
      monthsToDebtFree: 0,
      totalInterestPaid: 0,
      interestSavedVsMinimum: 0,
      monthsSavedVsMinimum: 0,
      payoffOrder: [],
      timeline: [],
      assumptions: ["No active debts with positive balance."],
    };
  }

  const sortDebts = (list: Debt[]) => {
    return [...list].sort((a, b) => {
      if (strategy === "snowball") return a.outstanding_amount - b.outstanding_amount;
      if (strategy === "avalanche") return b.interest_rate - a.interest_rate;
      return a.custom_priority - b.custom_priority || b.interest_rate - a.interest_rate;
    });
  };

  const runSim = (extraPool: number) => {
    const ordered = sortDebts(active);
    const states = ordered.map((d) => ({
      id: d.id,
      name: d.name,
      balance: toDecimal(d.outstanding_amount),
      rateMonthly: toDecimal(d.interest_rate).div(1200),
      minEmi:
        d.emi_amount > 0
          ? toDecimal(d.emi_amount)
          : toDecimal(calculateEmi(d.outstanding_amount, d.interest_rate, Math.max(1, d.remaining_tenure_months))),
      interestPaid: new Decimal(0),
      paidOffMonth: 0,
    }));

    const timeline: Array<{ month: number; totalRemaining: number; totalInterestCumulative: number }> = [];
    let cumulativeInterest = new Decimal(0);
    let month = 0;

    while (month < 480 && states.some((s) => s.balance.greaterThan(0.01))) {
      month++;
      // 1. Accrue monthly interest
      for (const s of states) {
        if (s.balance.lessThanOrEqualTo(0.01)) continue;
        const interest = s.balance.times(s.rateMonthly).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        s.balance = s.balance.plus(interest);
        s.interestPaid = s.interestPaid.plus(interest);
        cumulativeInterest = cumulativeInterest.plus(interest);
      }

      // 2. Pay minimums + capture freed-up minimums (snowball/avalanche rollover)
      let availableSnowball = toDecimal(extraPool);
      for (const s of states) {
        if (s.balance.lessThanOrEqualTo(0.01)) {
          availableSnowball = availableSnowball.plus(s.minEmi);
          continue;
        }
        const pay = Decimal.min(s.balance, s.minEmi);
        s.balance = s.balance.minus(pay);
        if (pay.lessThan(s.minEmi)) {
          availableSnowball = availableSnowball.plus(s.minEmi.minus(pay));
        }
        if (s.balance.lessThanOrEqualTo(0.01) && s.paidOffMonth === 0) {
          s.balance = new Decimal(0);
          s.paidOffMonth = month;
        }
      }

      // 3. Direct rolled-over + extra funds to highest-priority remaining debt
      for (const s of states) {
        if (availableSnowball.lessThanOrEqualTo(0.01)) break;
        if (s.balance.lessThanOrEqualTo(0.01)) continue;
        const extra = Decimal.min(s.balance, availableSnowball);
        s.balance = s.balance.minus(extra);
        availableSnowball = availableSnowball.minus(extra);
        if (s.balance.lessThanOrEqualTo(0.01) && s.paidOffMonth === 0) {
          s.balance = new Decimal(0);
          s.paidOffMonth = month;
        }
      }

      const remaining = states.reduce((acc, s) => acc.plus(s.balance), new Decimal(0));
      timeline.push({
        month,
        totalRemaining: round2(remaining),
        totalInterestCumulative: round2(cumulativeInterest),
      });
    }

    return { states, month, totalInterest: round2(cumulativeInterest), timeline };
  };

  const baseline = runSim(0);
  const accelerated = extraMonthlyBudget > 0 ? runSim(extraMonthlyBudget) : baseline;

  return {
    strategy,
    monthsToDebtFree: accelerated.month,
    totalInterestPaid: accelerated.totalInterest,
    interestSavedVsMinimum: round2(Math.max(0, baseline.totalInterest - accelerated.totalInterest)),
    monthsSavedVsMinimum: Math.max(0, baseline.month - accelerated.month),
    payoffOrder: accelerated.states
      .map((s) => ({
        debtId: s.id,
        name: s.name,
        payoffMonth: s.paidOffMonth || accelerated.month,
        totalInterestPaid: round2(s.interestPaid),
      }))
      .sort((a, b) => a.payoffMonth - b.payoffMonth),
    timeline: accelerated.timeline,
    assumptions: [
      "Assumes fixed interest rates and compounding monthly on remaining principal.",
      "Minimum EMIs from paid-off loans automatically roll over into the next target debt.",
      "Does not model prepayment penalty fees or variable rate resets.",
    ],
  };
}
