export type AccountType =
  | "savings"
  | "current"
  | "cash"
  | "credit_card"
  | "digital_wallet"
  | "fixed_deposit"
  | "recurring_deposit"
  | "investment"
  | "loan"
  | "other_asset";

export type TransactionType = "expense" | "income" | "transfer" | "refund";

export type PaymentMethod =
  | "upi"
  | "cash"
  | "debit_card"
  | "credit_card"
  | "neft"
  | "rtgs"
  | "imps"
  | "netbanking"
  | "auto_debit"
  | "other";

export type TargetType =
  | "monthly_spending"
  | "monthly_savings"
  | "annual_savings"
  | "fixed_by_date"
  | "weekly_spending"
  | "custom_recurring"
  | "emergency_fund";

export type BudgetStatus =
  | "fully_funded"
  | "partially_funded"
  | "overspent"
  | "underfunded"
  | "no_target";

export type AssetClass =
  | "stocks"
  | "mutual_funds"
  | "etfs"
  | "gold"
  | "fixed_deposit"
  | "ppf"
  | "epf"
  | "nps"
  | "crypto"
  | "real_estate"
  | "other";

export type DebtType =
  | "personal_loan"
  | "education_loan"
  | "home_loan"
  | "vehicle_loan"
  | "credit_card"
  | "borrowed"
  | "other";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  app_role: "owner" | "member";
  onboarding_completed: boolean;
  is_demo_enabled: boolean;
}

export interface UserPreferences {
  user_id: string;
  currency: string;
  date_format: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
  financial_year_start_month: number;
  number_format: "indian" | "international";
  theme: "light" | "dark" | "system";
  privacy_mode: boolean;
  salary_frequency: "monthly" | "biweekly" | "weekly" | "irregular";
  monthly_income_estimate: number;
  dashboard_layout: { widgets: string[] };
  exchange_rates: Record<string, number>;
  notification_prefs: Record<string, boolean>;
}

export interface Workspace {
  id: string;
  name: string;
  kind: "personal" | "shared";
  currency: string;
  owner_id: string;
  role?: "owner" | "editor" | "viewer";
}

export interface Account {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  type: AccountType;
  institution: string;
  currency: string;
  opening_balance: number;
  current_balance: number;
  credit_limit: number | null;
  is_budget_account: boolean;
  is_archived: boolean;
  is_demo: boolean;
  last_reconciled_at: string | null;
  notes: string;
  sort_order: number;
}

export interface CategoryGroup {
  id: string;
  workspace_id: string;
  name: string;
  sort_order: number;
  is_hidden: boolean;
  is_demo: boolean;
}

export interface Category {
  id: string;
  workspace_id: string;
  group_id: string;
  name: string;
  icon: string;
  color: string;
  kind: "expense" | "savings" | "debt" | "income";
  carry_forward: boolean;
  is_hidden: boolean;
  sort_order: number;
  is_demo: boolean;
}

export interface BudgetAllocation {
  id: string;
  workspace_id: string;
  month_key: string;
  category_id: string;
  assigned_amount: number;
  notes: string;
  is_demo: boolean;
}

export interface BudgetTarget {
  id: string;
  workspace_id: string;
  category_id: string;
  target_type: TargetType;
  target_amount: number;
  target_date: string | null;
  cadence_days: number | null;
  emergency_months: number | null;
  is_paused: boolean;
  snoozed_until: string | null;
  notes: string;
  is_demo: boolean;
}

export interface TransactionSplit {
  id?: string;
  category_id: string;
  amount: number;
  notes?: string;
}

export interface Transaction {
  id: string;
  workspace_id: string;
  type: TransactionType;
  amount: number;
  transaction_date: string;
  description: string;
  merchant_name: string;
  category_id: string | null;
  account_id: string;
  transfer_account_id: string | null;
  payment_method: PaymentMethod;
  notes: string;
  is_split: boolean;
  is_recurring: boolean;
  is_cleared: boolean;
  is_reconciled: boolean;
  goal_id: string | null;
  debt_id: string | null;
  import_hash: string | null;
  is_demo: boolean;
  created_at: string;
  splits?: TransactionSplit[];
  tags?: string[];
  receipts?: Array<{ id: string; file_name: string; storage_path: string }>;
}

export interface SavingsGoal {
  id: string;
  workspace_id: string;
  name: string;
  category_id: string | null;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  priority: "high" | "medium" | "low";
  monthly_contribution: number;
  icon: string;
  color: string;
  status: "active" | "paused" | "completed" | "archived";
  notes: string;
  is_demo: boolean;
}

export interface Debt {
  id: string;
  workspace_id: string;
  account_id: string | null;
  name: string;
  debt_type: DebtType;
  lender: string;
  principal_amount: number;
  outstanding_amount: number;
  interest_rate: number;
  emi_amount: number;
  remaining_tenure_months: number;
  start_date: string;
  end_date: string | null;
  custom_priority: number;
  notes: string;
  is_archived: boolean;
  is_demo: boolean;
}

export interface Subscription {
  id: string;
  workspace_id: string;
  name: string;
  amount: number;
  frequency: "weekly" | "monthly" | "quarterly" | "yearly";
  next_due_date: string;
  account_id: string | null;
  category_id: string | null;
  payment_method: PaymentMethod;
  status: "active" | "paused" | "archived";
  auto_create_reminder: boolean;
  notes: string;
  is_demo: boolean;
}

export interface InvestmentAsset {
  id: string;
  workspace_id: string;
  account_id: string | null;
  name: string;
  symbol: string;
  asset_class: AssetClass;
  quantity: number;
  average_buy_price: number;
  current_price: number;
  invested_amount: number;
  current_value: number;
  last_valued_at: string;
  notes: string;
  is_archived: boolean;
  is_demo: boolean;
}

export interface Reminder {
  id: string;
  workspace_id: string;
  title: string;
  reminder_type: "bill" | "subscription" | "emi" | "salary" | "goal" | "budget" | "custom";
  due_date: string;
  amount: number | null;
  is_completed: boolean;
  is_dismissed: boolean;
  is_demo: boolean;
}

export interface FinancialChallenge {
  id: string;
  workspace_id: string;
  title: string;
  challenge_type: string;
  target_amount: number | null;
  target_days: number;
  progress_days: number;
  category_id: string | null;
  start_date: string;
  end_date: string;
  status: "active" | "completed" | "failed" | "paused";
  is_demo: boolean;
}
