import { describe, expect, it } from "vitest";
import {
  computeBudgetMonthSnapshot,
  computeCashFlowSummary,
} from "@/lib/finance/budget-engine";
import { formatMoney } from "@/lib/finance/currency";
import type {
  Account,
  BudgetAllocation,
  BudgetTarget,
  Category,
  CategoryGroup,
  Transaction,
} from "@/lib/finance/types";

const WS = "ws-1";
const USER = "user-1";

function makeAccount(overrides: Partial<Account>): Account {
  return {
    id: "acc-1",
    workspace_id: WS,
    user_id: USER,
    name: "HDFC Savings",
    type: "savings",
    institution: "HDFC",
    currency: "INR",
    opening_balance: 0,
    current_balance: 0,
    credit_limit: null,
    is_budget_account: true,
    is_archived: false,
    is_demo: false,
    last_reconciled_at: null,
    notes: "",
    sort_order: 1,
    ...overrides,
  };
}

const group: CategoryGroup = {
  id: "grp-1",
  workspace_id: WS,
  name: "Monthly Essentials",
  sort_order: 1,
  is_hidden: false,
  is_demo: false,
};

function makeCat(id: string, name: string, carry = true): Category {
  return {
    id,
    workspace_id: WS,
    group_id: "grp-1",
    name,
    icon: "wallet",
    color: "#15803d",
    kind: "expense",
    carry_forward: carry,
    is_hidden: false,
    sort_order: 1,
    is_demo: false,
  };
}

describe("Zero-Based Budgeting & Cash Flow Engine", () => {
  it("assigns every rupee of ₹50,000 salary cleanly so Ready to Assign equals ₹0", () => {
    const accounts = [makeAccount({ id: "hdfc", current_balance: 50000 })];
    const cats = [
      makeCat("rent", "Rent"),
      makeCat("groc", "Groceries"),
      makeCat("trans", "Transport"),
      makeCat("gym", "Gym"),
      makeCat("edu", "Education"),
      makeCat("ent", "Entertainment"),
      makeCat("emerg", "Emergency savings"),
      makeCat("inv", "Investments"),
      makeCat("misc", "Miscellaneous"),
    ];
    const amounts: Record<string, number> = {
      rent: 10000,
      groc: 5000,
      trans: 2000,
      gym: 2000,
      edu: 5000,
      ent: 2000,
      emerg: 10000,
      inv: 10000,
      misc: 4000,
    };
    const allocations: BudgetAllocation[] = Object.entries(amounts).map(([cid, amt]) => ({
      id: `al-${cid}`,
      workspace_id: WS,
      month_key: "2026-12",
      category_id: cid,
      assigned_amount: amt,
      notes: "",
      is_demo: false,
    }));
    const transactions: Transaction[] = [
      {
        id: "tx-sal",
        workspace_id: WS,
        type: "income",
        amount: 50000,
        transaction_date: "2026-12-01",
        description: "Salary",
        merchant_name: "Employer",
        category_id: null,
        account_id: "hdfc",
        transfer_account_id: null,
        payment_method: "neft",
        notes: "",
        is_split: false,
        is_recurring: true,
        is_cleared: true,
        is_reconciled: false,
        goal_id: null,
        debt_id: null,
        import_hash: null,
        is_demo: false,
        created_at: "2026-12-01T00:00:00Z",
      },
    ];

    const snap = computeBudgetMonthSnapshot({
      monthKey: "2026-12",
      accounts,
      categoryGroups: [group],
      categories: cats,
      allocations,
      targets: [],
      transactions,
    });

    expect(snap.readyToAssign).toBe(0);
    expect(snap.totalAssignedThisMonth).toBe(50000);
    expect(snap.categoryMap["rent"].available).toBe(10000);
  });

  it("never counts transfers or credit card bill payments as expenses or income", () => {
    const transactions: Transaction[] = [
      {
        id: "tx-1",
        workspace_id: WS,
        type: "expense",
        amount: 2000,
        transaction_date: "2026-12-05",
        description: "Dinner on CC",
        merchant_name: "Restaurant",
        category_id: "dining",
        account_id: "icici-cc",
        transfer_account_id: null,
        payment_method: "credit_card",
        notes: "",
        is_split: false,
        is_recurring: false,
        is_cleared: true,
        is_reconciled: false,
        goal_id: null,
        debt_id: null,
        import_hash: null,
        is_demo: false,
        created_at: "2026-12-05T00:00:00Z",
      },
      {
        id: "tx-2",
        workspace_id: WS,
        type: "transfer",
        amount: 2000,
        transaction_date: "2026-12-10",
        description: "CC Bill Payment",
        merchant_name: "ICICI",
        category_id: null,
        account_id: "hdfc",
        transfer_account_id: "icici-cc",
        payment_method: "upi",
        notes: "",
        is_split: false,
        is_recurring: false,
        is_cleared: true,
        is_reconciled: false,
        goal_id: null,
        debt_id: null,
        import_hash: null,
        is_demo: false,
        created_at: "2026-12-10T00:00:00Z",
      },
    ];

    const cf = computeCashFlowSummary(transactions, "2026-12-01", "2026-12-31");
    expect(cf.expenses).toBe(2000); // NOT 4000!
    expect(cf.income).toBe(0);
  });

  it("handles refunds and split transactions accurately, and rolls unspent funds forward", () => {
    const accounts = [makeAccount({ id: "hdfc", opening_balance: 30000, current_balance: 27000 })];
    const cats = [makeCat("groc", "Groceries", true), makeCat("shop", "Shopping", true)];
    const allocations: BudgetAllocation[] = [
      {
        id: "al-1",
        workspace_id: WS,
        month_key: "2026-11",
        category_id: "groc",
        assigned_amount: 6000,
        notes: "",
        is_demo: false,
      },
      {
        id: "al-2",
        workspace_id: WS,
        month_key: "2026-12",
        category_id: "groc",
        assigned_amount: 4000,
        notes: "",
        is_demo: false,
      },
    ];

    const transactions: Transaction[] = [
      {
        id: "tx-split",
        workspace_id: WS,
        type: "expense",
        amount: 3500,
        transaction_date: "2026-11-12",
        description: "DMart Split",
        merchant_name: "DMart",
        category_id: null,
        account_id: "hdfc",
        transfer_account_id: null,
        payment_method: "upi",
        notes: "",
        is_split: true,
        is_recurring: false,
        is_cleared: true,
        is_reconciled: false,
        goal_id: null,
        debt_id: null,
        import_hash: null,
        is_demo: false,
        created_at: "2026-11-12T00:00:00Z",
        splits: [
          { category_id: "groc", amount: 2500 },
          { category_id: "shop", amount: 1000 },
        ],
      },
      {
        id: "tx-refund",
        workspace_id: WS,
        type: "refund",
        amount: 500,
        transaction_date: "2026-11-15",
        description: "Damaged item refund",
        merchant_name: "DMart",
        category_id: "groc",
        account_id: "hdfc",
        transfer_account_id: null,
        payment_method: "upi",
        notes: "",
        is_split: false,
        is_recurring: false,
        is_cleared: true,
        is_reconciled: false,
        goal_id: null,
        debt_id: null,
        import_hash: null,
        is_demo: false,
        created_at: "2026-11-15T00:00:00Z",
      },
    ];

    // Nov Groceries: 6000 assigned - 2500 + 500 refund = 4000 left -> carries forward to Dec!
    // Dec Groceries: 4000 carried + 4000 assigned = 8000 available
    const decSnap = computeBudgetMonthSnapshot({
      monthKey: "2026-12",
      accounts,
      categoryGroups: [group],
      categories: cats,
      allocations,
      targets: [],
      transactions,
    });

    expect(decSnap.categoryMap["groc"].carriedForward).toBe(4000);
    expect(decSnap.categoryMap["groc"].available).toBe(8000);

    const novCf = computeCashFlowSummary(transactions, "2026-11-01", "2026-11-30");
    expect(novCf.expenses).toBe(3000); // 3500 - 500 refund
    expect(novCf.byCategory["groc"]).toBe(2000);
    expect(novCf.byCategory["shop"]).toBe(1000);
  });

  it("calculates fixed-date savings target recommendations accurately", () => {
    const accounts = [makeAccount({ id: "hdfc", opening_balance: 50000 })];
    const cats = [makeCat("travel", "Travel Goal")];
    const targets: BudgetTarget[] = [
      {
        id: "t-1",
        workspace_id: WS,
        category_id: "travel",
        target_type: "fixed_by_date",
        target_amount: 36000,
        target_date: "2027-11-01", // 12 months inclusive from 2026-12
        cadence_days: null,
        emergency_months: null,
        is_paused: false,
        snoozed_until: null,
        notes: "",
        is_demo: false,
      },
    ];

    const snap = computeBudgetMonthSnapshot({
      monthKey: "2026-12",
      accounts,
      categoryGroups: [group],
      categories: cats,
      allocations: [],
      targets,
      transactions: [],
    });

    expect(snap.categoryMap["travel"].suggestedMonthly).toBe(3000);
    expect(snap.categoryMap["travel"].status).toBe("underfunded");
  });

  it("formats Indian numbering and compact Lakhs/Crores accurately", () => {
    expect(formatMoney(125000)).toBe("₹1,25,000");
    expect(formatMoney(1250000, { compact: true })).toBe("₹12.50 L");
    expect(formatMoney(15000000, { compact: true })).toBe("₹1.50 Cr");
    expect(formatMoney(5000, { privacyMode: true })).toBe("₹•••••");
  });
});
