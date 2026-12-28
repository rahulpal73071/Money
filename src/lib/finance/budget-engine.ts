import Decimal from "decimal.js";
import { addMonthsToKey, formatMoney, getMonthKey, round2, toDecimal } from "./currency";
import type {
  Account,
  BudgetAllocation,
  BudgetStatus,
  BudgetTarget,
  Category,
  CategoryGroup,
  Transaction,
} from "./types";

export interface CategoryMonthBudgetRow {
  category: Category;
  carriedForward: number;
  assigned: number;
  activity: number;
  available: number;
  target: BudgetTarget | null;
  targetRequired: number;
  targetShortfall: number;
  suggestedMonthly: number;
  completionPct: number;
  expectedCompletionDate: string | null;
  targetExplanation: string | null;
  status: BudgetStatus;
}

export interface GroupBudgetSummary {
  group: CategoryGroup;
  rows: CategoryMonthBudgetRow[];
  totalAssigned: number;
  totalActivity: number;
  totalAvailable: number;
}

export interface MonthlyBudgetSnapshot {
  monthKey: string;
  readyToAssign: number;
  totalOnBudgetCash: number;
  totalInflowsThisMonth: number;
  totalAssignedThisMonth: number;
  totalActivityThisMonth: number;
  totalAvailableAcrossCategories: number;
  overspentTotal: number;
  underfundedTotal: number;
  groups: GroupBudgetSummary[];
  categoryMap: Record<string, CategoryMonthBudgetRow>;
}

function monthsBetweenInclusive(startKey: string, endKey: string): number {
  const [sy, sm] = startKey.split("-").map(Number);
  const [ey, em] = endKey.split("-").map(Number);
  return Math.max(1, (ey - sy) * 12 + (em - sm) + 1);
}

/**
 * Computes exact category-level transaction activity for a given month.
 * Rules:
 * - Transfers are NEVER counted as expenses or income.
 * - Refunds reduce spending in the category (positive activity).
 * - Split transactions distribute exact split amounts to each split's category.
 */
export function computeMonthlyCategoryActivity(
  transactions: Transaction[],
  monthKey: string
): Record<string, Decimal> {
  const map: Record<string, Decimal> = {};
  const add = (catId: string | null | undefined, delta: Decimal) => {
    if (!catId) return;
    map[catId] = (map[catId] ?? new Decimal(0)).plus(delta);
  };

  for (const tx of transactions) {
    if (!tx.transaction_date.startsWith(monthKey)) continue;
    if (tx.type === "transfer") continue;

    if (tx.is_split && tx.splits && tx.splits.length > 0) {
      const sign = tx.type === "expense" ? -1 : tx.type === "refund" ? 1 : 0;
      if (sign === 0) continue;
      for (const s of tx.splits) {
        add(s.category_id, toDecimal(s.amount).times(sign));
      }
      continue;
    }

    if (tx.type === "expense") {
      add(tx.category_id, toDecimal(tx.amount).negated());
    } else if (tx.type === "refund") {
      add(tx.category_id, toDecimal(tx.amount));
    }
  }

  return map;
}

/**
 * Evaluates a category target for the active month, returning needed contribution,
 * shortfall, expected completion date, and human-friendly explanation.
 */
export function evaluateCategoryTarget(params: {
  target: BudgetTarget | null;
  monthKey: string;
  assigned: Decimal;
  carriedForward: Decimal;
  available: Decimal;
  currency?: string;
}): {
  required: number;
  shortfall: number;
  suggestedMonthly: number;
  completionPct: number;
  expectedCompletionDate: string | null;
  explanation: string | null;
  isSatisfied: boolean;
} {
  const { target, monthKey, assigned, carriedForward, available, currency = "INR" } = params;
  if (!target) {
    return {
      required: 0,
      shortfall: 0,
      suggestedMonthly: 0,
      completionPct: 0,
      expectedCompletionDate: null,
      explanation: null,
      isSatisfied: true,
    };
  }

  const todayStr = `${monthKey}-01`;
  if (target.is_paused || (target.snoozed_until && target.snoozed_until >= todayStr)) {
    return {
      required: 0,
      shortfall: 0,
      suggestedMonthly: 0,
      completionPct: Math.min(100, round2(available.div(target.target_amount).times(100))),
      expectedCompletionDate: target.target_date,
      explanation: target.is_paused ? "Target paused" : `Snoozed until ${target.snoozed_until}`,
      isSatisfied: true,
    };
  }

  const goalAmt = toDecimal(target.target_amount);
  let monthlyNeeded = goalAmt;
  let remainingTotal = Decimal.max(0, goalAmt.minus(available));
  let explanation: string | null = null;
  let expectedDate: string | null = target.target_date;

  if (target.target_type === "monthly_spending") {
    // Top-up so available (carry + assigned) starts the month at target_amount
    monthlyNeeded = Decimal.max(0, goalAmt.minus(carriedForward));
    remainingTotal = Decimal.max(0, monthlyNeeded.minus(assigned));
    explanation = `Keep ${formatMoney(goalAmt, { currency })} funded each month for spending.`;
  } else if (target.target_type === "weekly_spending") {
    // Scale weekly spending limit cleanly (4.33 weeks/month, or 4 weeks minimum)
    const monthlyLimit = goalAmt.times(4.33).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    monthlyNeeded = Decimal.max(0, monthlyLimit.minus(carriedForward));
    remainingTotal = Decimal.max(0, monthlyNeeded.minus(assigned));
    explanation = `Weekly limit ${formatMoney(goalAmt, { currency })} (~${formatMoney(monthlyLimit, { currency })}/mo).`;
  } else if (target.target_type === "monthly_savings") {
    monthlyNeeded = goalAmt;
    remainingTotal = Decimal.max(0, goalAmt.minus(assigned));
    explanation = `Assign ${formatMoney(goalAmt, { currency })} every month.`;
  } else if (target.target_type === "annual_savings") {
    monthlyNeeded = goalAmt.div(12).toDecimalPlaces(2, Decimal.ROUND_CEIL);
    remainingTotal = Decimal.max(0, monthlyNeeded.minus(assigned));
    explanation = `Save ${formatMoney(monthlyNeeded, { currency })}/mo to reach ${formatMoney(goalAmt, { currency })} annually.`;
  } else if (target.target_type === "fixed_by_date" && target.target_date) {
    const endKey = target.target_date.slice(0, 7);
    const monthsLeft = monthsBetweenInclusive(monthKey, endKey);
    const stillNeededBeforeMonth = Decimal.max(0, goalAmt.minus(carriedForward));
    monthlyNeeded = stillNeededBeforeMonth.div(monthsLeft).toDecimalPlaces(0, Decimal.ROUND_CEIL);
    remainingTotal = Decimal.max(0, monthlyNeeded.minus(assigned));
    explanation = `Save ${formatMoney(monthlyNeeded, { currency })} per month to reach ${formatMoney(goalAmt, { currency })} in ${monthsLeft} month${monthsLeft === 1 ? "" : "s"}.`;
  } else if (target.target_type === "custom_recurring") {
    const days = Math.max(1, target.cadence_days ?? 30);
    monthlyNeeded = goalAmt.times(30).div(days).toDecimalPlaces(0, Decimal.ROUND_CEIL);
    remainingTotal = Decimal.max(0, monthlyNeeded.minus(assigned));
    explanation = `Recurring ${formatMoney(goalAmt, { currency })} every ${days} days (~${formatMoney(monthlyNeeded, { currency })}/mo).`;
  } else if (target.target_type === "emergency_fund") {
    const alreadySaved = Decimal.max(0, available);
    const remainingToGoal = Decimal.max(0, goalAmt.minus(alreadySaved));
    monthlyNeeded = remainingToGoal.greaterThan(0)
      ? Decimal.min(remainingToGoal, goalAmt.div(12).toDecimalPlaces(0, Decimal.ROUND_CEIL))
      : new Decimal(0);
    remainingTotal = Decimal.max(0, monthlyNeeded.minus(assigned));
    if (monthlyNeeded.greaterThan(0) && remainingToGoal.greaterThan(0)) {
      const estMonths = remainingToGoal.div(monthlyNeeded).ceil().toNumber();
      expectedDate = `${addMonthsToKey(monthKey, estMonths)}-01`;
    }
    explanation =
      remainingToGoal.isZero()
        ? `Emergency target of ${formatMoney(goalAmt, { currency })} fully covered.`
        : `${formatMoney(remainingToGoal, { currency })} left to reach your ${formatMoney(goalAmt, { currency })} emergency buffer.`;
  }

  const fundedThisMonth =
    target.target_type === "monthly_spending" || target.target_type === "weekly_spending"
      ? carriedForward.plus(assigned)
      : assigned;
  const required = round2(monthlyNeeded);
  const shortfall = round2(remainingTotal);
  const completionBase =
    target.target_type === "fixed_by_date" || target.target_type === "emergency_fund"
      ? available
      : fundedThisMonth;
  const denom =
    target.target_type === "fixed_by_date" || target.target_type === "emergency_fund"
      ? goalAmt
      : Decimal.max(1, monthlyNeeded);
  const completionPct = Math.max(0, Math.min(100, round2(completionBase.div(denom).times(100))));

  return {
    required,
    shortfall,
    suggestedMonthly: round2(monthlyNeeded),
    completionPct,
    expectedCompletionDate: expectedDate,
    explanation,
    isSatisfied: shortfall <= 0,
  };
}

/**
 * Core YNAB-inspired Zero-Based Budget Engine.
 *
 * Financial Invariants enforced:
 * 1. Total On-Budget Available Funds = Sum(opening_balance of on-budget accounts) + Sum(all inflows up to monthKey)
 *    - Transfers between on-budget accounts net to 0.
 *    - Transfers out to off-budget tracking accounts (e.g. investment) reduce on-budget pool unless categorized.
 * 2. Ready to Assign = Total On-Budget Cash/Inflows (up to monthKey) - Total Assigned (up to monthKey) - Uncovered Cash Overspending carried over.
 * 3. Category Available rolls forward positive unspent balances when `carry_forward = true`.
 */
export function computeBudgetMonthSnapshot(params: {
  monthKey: string;
  accounts: Account[];
  categoryGroups: CategoryGroup[];
  categories: Category[];
  allocations: BudgetAllocation[];
  targets: BudgetTarget[];
  transactions: Transaction[];
  currency?: string;
}): MonthlyBudgetSnapshot {
  const {
    monthKey,
    accounts,
    categoryGroups,
    categories,
    allocations,
    targets,
    transactions,
    currency = "INR",
  } = params;

  const budgetAccounts = accounts.filter((a) => a.is_budget_account && !a.is_archived);
  const budgetAccountIds = new Set(budgetAccounts.map((a) => a.id));

  // Determine chronological month sequence from earliest tx/allocation to requested monthKey
  const allMonthKeys = new Set<string>([monthKey]);
  for (const tx of transactions) {
    const mk = tx.transaction_date.slice(0, 7);
    if (mk <= monthKey) allMonthKeys.add(mk);
  }
  for (const al of allocations) {
    if (al.month_key <= monthKey) allMonthKeys.add(al.month_key);
  }
  const sortedMonths = Array.from(allMonthKeys).sort();

  // Map allocations by month -> categoryId
  const allocByMonth: Record<string, Record<string, Decimal>> = {};
  for (const al of allocations) {
    if (al.month_key > monthKey) continue;
    if (!allocByMonth[al.month_key]) allocByMonth[al.month_key] = {};
    allocByMonth[al.month_key][al.category_id] = (
      allocByMonth[al.month_key][al.category_id] ?? new Decimal(0)
    ).plus(toDecimal(al.assigned_amount));
  }

  const targetByCat: Record<string, BudgetTarget> = {};
  for (const t of targets) targetByCat[t.category_id] = t;

  // Opening balance pool of on-budget accounts (positive cash - starting CC debt)
  // Note: Starting CC debt shouldn't reduce cash ready to assign unless paid, while cash/bank opening balances ARE ready to assign.
  let openingBudgetPool = new Decimal(0);
  for (const acc of budgetAccounts) {
    if (acc.type !== "credit_card") {
      openingBudgetPool = openingBudgetPool.plus(toDecimal(acc.opening_balance));
    }
  }

  // Track cumulative cash inflows into on-budget accounts & cumulative assigned
  let cumulativeInflows = new Decimal(0);
  let cumulativeAssigned = new Decimal(0);
  let cumulativeUncoveredOverspending = new Decimal(0);

  // Rolling category available across months
  const prevAvailable: Record<string, Decimal> = {};
  for (const cat of categories) prevAvailable[cat.id] = new Decimal(0);

  let currentActivityMap: Record<string, Decimal> = {};
  const currentCarryMap: Record<string, Decimal> = {};
  const currentAssignedMap: Record<string, Decimal> = {};

  for (const mk of sortedMonths) {
    const monthAct = computeMonthlyCategoryActivity(
      transactions.filter((t) => budgetAccountIds.has(t.account_id)),
      mk
    );
    const monthAlloc = allocByMonth[mk] ?? {};

    // Inflows for mk: income on budget accounts + net transfers from off-budget to on-budget
    // Outflows from on-budget to off-budget (e.g. SIP transfer) that have no category reduce Ready to Assign pool
    for (const tx of transactions) {
      if (!tx.transaction_date.startsWith(mk)) continue;
      if (tx.type === "income" && budgetAccountIds.has(tx.account_id)) {
        cumulativeInflows = cumulativeInflows.plus(toDecimal(tx.amount));
      } else if (tx.type === "transfer") {
        const srcOn = budgetAccountIds.has(tx.account_id);
        const dstOn = tx.transfer_account_id ? budgetAccountIds.has(tx.transfer_account_id) : false;
        if (srcOn && !dstOn) {
          cumulativeInflows = cumulativeInflows.minus(toDecimal(tx.amount));
        } else if (!srcOn && dstOn) {
          cumulativeInflows = cumulativeInflows.plus(toDecimal(tx.amount));
        }
      } else if (tx.type === "expense" && !tx.category_id && !tx.is_split && budgetAccountIds.has(tx.account_id)) {
        // Uncategorized cash/reconciliation expense directly reduces unassigned pool
        cumulativeInflows = cumulativeInflows.minus(toDecimal(tx.amount));
      } else if (tx.type === "refund" && !tx.category_id && !tx.is_split && budgetAccountIds.has(tx.account_id)) {
        cumulativeInflows = cumulativeInflows.plus(toDecimal(tx.amount));
      }
    }

    for (const cat of categories) {
      const carry = cat.carry_forward
        ? Decimal.max(0, prevAvailable[cat.id] ?? new Decimal(0))
        : new Decimal(0);
      const assigned = monthAlloc[cat.id] ?? new Decimal(0);
      const activity = monthAct[cat.id] ?? new Decimal(0);
      const available = carry.plus(assigned).plus(activity);

      cumulativeAssigned = cumulativeAssigned.plus(assigned);

      if (mk === monthKey) {
        currentCarryMap[cat.id] = carry;
        currentAssignedMap[cat.id] = assigned;
        currentActivityMap = monthAct;
      } else if (available.isNegative()) {
        // Prior month overspending gets absorbed from Ready to Assign on rollover
        cumulativeUncoveredOverspending = cumulativeUncoveredOverspending.plus(available.abs());
      }

      prevAvailable[cat.id] = available;
    }
  }

  const totalPoolUpToMonth = openingBudgetPool.plus(cumulativeInflows);
  const readyToAssign = round2(
    totalPoolUpToMonth.minus(cumulativeAssigned).minus(cumulativeUncoveredOverspending)
  );

  // This month inflows
  let totalInflowsThisMonth = new Decimal(0);
  for (const tx of transactions) {
    if (!tx.transaction_date.startsWith(monthKey)) continue;
    if (tx.type === "income" && budgetAccountIds.has(tx.account_id)) {
      totalInflowsThisMonth = totalInflowsThisMonth.plus(toDecimal(tx.amount));
    }
  }

  const totalOnBudgetCash = round2(
    budgetAccounts
      .filter((a) => a.type !== "credit_card")
      .reduce((acc, a) => acc.plus(toDecimal(a.current_balance)), new Decimal(0))
  );

  let totalAssignedThisMonth = new Decimal(0);
  let totalActivityThisMonth = new Decimal(0);
  let totalAvailableAcrossCategories = new Decimal(0);
  let overspentTotal = new Decimal(0);
  let underfundedTotal = new Decimal(0);

  const categoryMap: Record<string, CategoryMonthBudgetRow> = {};

  const sortedGroups = [...categoryGroups]
    .filter((g) => !g.is_hidden)
    .sort((a, b) => a.sort_order - b.sort_order);

  const groups: GroupBudgetSummary[] = sortedGroups.map((group) => {
    const groupCats = categories
      .filter((c) => c.group_id === group.id && !c.is_hidden)
      .sort((a, b) => a.sort_order - b.sort_order);

    let gAssigned = new Decimal(0);
    let gActivity = new Decimal(0);
    let gAvailable = new Decimal(0);

    const rows: CategoryMonthBudgetRow[] = groupCats.map((cat) => {
      const carry = currentCarryMap[cat.id] ?? new Decimal(0);
      const assigned = currentAssignedMap[cat.id] ?? new Decimal(0);
      const activity = currentActivityMap[cat.id] ?? new Decimal(0);
      const available = carry.plus(assigned).plus(activity);
      const target = targetByCat[cat.id] ?? null;

      const targetEval = evaluateCategoryTarget({
        target,
        monthKey,
        assigned,
        carriedForward: carry,
        available,
        currency,
      });

      let status: BudgetStatus = "no_target";
      if (available.isNegative()) {
        status = "overspent";
      } else if (target) {
        if (targetEval.isSatisfied) {
          status = "fully_funded";
        } else if (assigned.greaterThan(0) || carry.greaterThan(0)) {
          status = "partially_funded";
        } else {
          status = "underfunded";
        }
      }

      totalAssignedThisMonth = totalAssignedThisMonth.plus(assigned);
      totalActivityThisMonth = totalActivityThisMonth.plus(activity);
      totalAvailableAcrossCategories = totalAvailableAcrossCategories.plus(available);

      if (available.isNegative()) {
        overspentTotal = overspentTotal.plus(available.abs());
      }
      if (targetEval.shortfall > 0 && status !== "overspent") {
        underfundedTotal = underfundedTotal.plus(toDecimal(targetEval.shortfall));
      }

      gAssigned = gAssigned.plus(assigned);
      gActivity = gActivity.plus(activity);
      gAvailable = gAvailable.plus(available);

      const row: CategoryMonthBudgetRow = {
        category: cat,
        carriedForward: round2(carry),
        assigned: round2(assigned),
        activity: round2(activity),
        available: round2(available),
        target,
        targetRequired: targetEval.required,
        targetShortfall: targetEval.shortfall,
        suggestedMonthly: targetEval.suggestedMonthly,
        completionPct: targetEval.completionPct,
        expectedCompletionDate: targetEval.expectedCompletionDate,
        targetExplanation: targetEval.explanation,
        status,
      };
      categoryMap[cat.id] = row;
      return row;
    });

    return {
      group,
      rows,
      totalAssigned: round2(gAssigned),
      totalActivity: round2(gActivity),
      totalAvailable: round2(gAvailable),
    };
  });

  return {
    monthKey,
    readyToAssign,
    totalOnBudgetCash,
    totalInflowsThisMonth: round2(totalInflowsThisMonth),
    totalAssignedThisMonth: round2(totalAssignedThisMonth),
    totalActivityThisMonth: round2(totalActivityThisMonth),
    totalAvailableAcrossCategories: round2(totalAvailableAcrossCategories),
    overspentTotal: round2(overspentTotal),
    underfundedTotal: round2(underfundedTotal),
    groups,
    categoryMap,
  };
}

/**
 * Computes net cash flow metrics for a date range, strictly excluding transfers
 * and treating refunds as expense reductions.
 */
export function computeCashFlowSummary(
  transactions: Transaction[],
  startDate?: string,
  endDate?: string
): {
  income: number;
  expenses: number;
  netSavings: number;
  savingsRate: number;
  byCategory: Record<string, number>;
  byMerchant: Record<string, number>;
} {
  let income = new Decimal(0);
  let expenses = new Decimal(0);
  const byCat: Record<string, Decimal> = {};
  const byMerch: Record<string, Decimal> = {};

  for (const tx of transactions) {
    if (startDate && tx.transaction_date < startDate) continue;
    if (endDate && tx.transaction_date > endDate) continue;
    if (tx.type === "transfer") continue;

    const amt = toDecimal(tx.amount);
    if (tx.type === "income") {
      income = income.plus(amt);
    } else if (tx.type === "expense") {
      expenses = expenses.plus(amt);
      if (tx.is_split && tx.splits?.length) {
        for (const s of tx.splits) {
          byCat[s.category_id] = (byCat[s.category_id] ?? new Decimal(0)).plus(toDecimal(s.amount));
        }
      } else if (tx.category_id) {
        byCat[tx.category_id] = (byCat[tx.category_id] ?? new Decimal(0)).plus(amt);
      }
      if (tx.merchant_name) {
        byMerch[tx.merchant_name] = (byMerch[tx.merchant_name] ?? new Decimal(0)).plus(amt);
      }
    } else if (tx.type === "refund") {
      expenses = expenses.minus(amt);
      if (tx.is_split && tx.splits?.length) {
        for (const s of tx.splits) {
          byCat[s.category_id] = (byCat[s.category_id] ?? new Decimal(0)).minus(toDecimal(s.amount));
        }
      } else if (tx.category_id) {
        byCat[tx.category_id] = (byCat[tx.category_id] ?? new Decimal(0)).minus(amt);
      }
    }
  }

  const net = income.minus(expenses);
  const savingsRate = income.greaterThan(0)
    ? round2(net.div(income).times(100))
    : 0;

  const byCategory: Record<string, number> = {};
  for (const [k, v] of Object.entries(byCat)) {
    const val = round2(v);
    if (val > 0) byCategory[k] = val;
  }

  const byMerchant: Record<string, number> = {};
  for (const [k, v] of Object.entries(byMerch)) {
    const val = round2(v);
    if (val > 0) byMerchant[k] = val;
  }

  return {
    income: round2(income),
    expenses: round2(Decimal.max(0, expenses)),
    netSavings: round2(net),
    savingsRate,
    byCategory,
    byMerchant,
  };
}

export function getCurrentMonthKey(): string {
  return getMonthKey(new Date());
}
