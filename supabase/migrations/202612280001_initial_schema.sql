-- =============================================================================
-- Money — Personal Finance OS
-- Migration 0001: Core Schema, Constraints, Indexes, RLS & Storage
-- =============================================================================

-- Private schema for internal RLS helpers (not exposed via PostgREST Data API)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, postgres, service_role, supabase_auth_admin;

-- -----------------------------------------------------------------------------
-- 1. Profiles, Preferences & Access Control (Max 5 Users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  avatar_url text,
  app_role text not null default 'member' check (app_role in ('owner', 'member')),
  onboarding_completed boolean not null default false,
  is_demo_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  currency text not null default 'INR',
  date_format text not null default 'DD/MM/YYYY' check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  financial_year_start_month integer not null default 4 check (financial_year_start_month between 1 and 12),
  number_format text not null default 'indian' check (number_format in ('indian', 'international')),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  privacy_mode boolean not null default false,
  salary_frequency text not null default 'monthly' check (salary_frequency in ('monthly', 'biweekly', 'weekly', 'irregular')),
  monthly_income_estimate numeric(14,2) not null default 0 check (monthly_income_estimate >= 0),
  dashboard_layout jsonb not null default '{"widgets":["net_worth","cash_vs_debt","income_expense_chart","spending_trend","category_breakdown","recent_transactions","upcoming_bills","goal_progress","budget_health","financial_insights"]}'::jsonb,
  exchange_rates jsonb not null default '{"INR":1,"USD":84.5,"EUR":91.2,"GBP":107.4,"AED":23.0,"SGD":63.1}'::jsonb,
  notification_prefs jsonb not null default '{"bill_reminders":true,"budget_alerts":true,"goal_milestones":true,"subscription_renewals":true}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'personal' check (kind in ('personal', 'shared')),
  currency text not null default 'INR',
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workspaces_owner_id_idx on public.workspaces (owner_id);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'editor' check (role in ('owner', 'editor', 'viewer')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index workspace_members_user_id_idx on public.workspace_members (user_id);
create index workspace_members_workspace_id_idx on public.workspace_members (workspace_id);

create table public.user_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  invite_token_hash text not null unique,
  app_role text not null default 'member' check (app_role in ('member')),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  workspace_role text check (workspace_role is null or workspace_role in ('editor', 'viewer')),
  invited_by uuid not null references public.profiles (id) on delete cascade,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index user_invitations_email_idx on public.user_invitations (lower(email));
create index user_invitations_invited_by_idx on public.user_invitations (invited_by);
create index user_invitations_workspace_id_idx on public.user_invitations (workspace_id);

-- -----------------------------------------------------------------------------
-- 2. Private Security Helper Functions (SECURITY DEFINER in private schema)
-- -----------------------------------------------------------------------------
create or replace function private.can_read_workspace(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
  );
$$;

create or replace function private.can_write_workspace(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'editor')
  );
$$;

create or replace function private.is_workspace_owner(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role = 'owner'
  );
$$;

create or replace function private.is_app_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.app_role = 'owner'
  );
$$;

create or replace function private.shares_workspace_with(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m1
    join public.workspace_members m2 on m1.workspace_id = m2.workspace_id
    where m1.user_id = (select auth.uid())
      and m2.user_id = p_other_user_id
  );
$$;

create or replace function private.safe_uuid(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_text::uuid;
exception
  when others then
    return null;
end;
$$;

revoke execute on function private.can_read_workspace(uuid) from public, anon;
revoke execute on function private.can_write_workspace(uuid) from public, anon;
revoke execute on function private.is_workspace_owner(uuid) from public, anon;
revoke execute on function private.is_app_owner() from public, anon;
revoke execute on function private.shares_workspace_with(uuid) from public, anon;
revoke execute on function private.safe_uuid(text) from public, anon;
grant execute on function private.can_read_workspace(uuid) to authenticated;
grant execute on function private.can_write_workspace(uuid) to authenticated;
grant execute on function private.is_workspace_owner(uuid) to authenticated;
grant execute on function private.is_app_owner() to authenticated;
grant execute on function private.shares_workspace_with(uuid) to authenticated;
grant execute on function private.safe_uuid(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Accounts & Balance History
-- -----------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  type text not null check (type in (
    'savings', 'current', 'cash', 'credit_card', 'digital_wallet',
    'fixed_deposit', 'recurring_deposit', 'investment', 'loan', 'other_asset'
  )),
  institution text not null default '',
  currency text not null default 'INR',
  opening_balance numeric(14,2) not null default 0,
  current_balance numeric(14,2) not null default 0,
  credit_limit numeric(14,2) check (credit_limit is null or credit_limit >= 0),
  is_budget_account boolean not null default true,
  is_archived boolean not null default false,
  is_demo boolean not null default false,
  last_reconciled_at timestamptz,
  notes text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index accounts_workspace_id_idx on public.accounts (workspace_id);
create index accounts_user_id_idx on public.accounts (user_id);

create table public.account_balance_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  balance numeric(14,2) not null,
  recorded_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('opening', 'transaction', 'reconciliation', 'manual')),
  note text not null default '',
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null
);

create index account_balance_history_workspace_idx on public.account_balance_history (workspace_id);
create index account_balance_history_account_recorded_idx on public.account_balance_history (account_id, recorded_at desc);

-- -----------------------------------------------------------------------------
-- 4. Categories, Category Groups & Zero-Based Budget Engine Tables
-- -----------------------------------------------------------------------------
create table public.category_groups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  is_system boolean not null default false,
  is_hidden boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index category_groups_workspace_idx on public.category_groups (workspace_id, sort_order);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  group_id uuid not null references public.category_groups (id) on delete cascade,
  name text not null,
  icon text not null default 'wallet',
  color text not null default '#15803d',
  kind text not null default 'expense' check (kind in ('expense', 'savings', 'debt', 'income')),
  carry_forward boolean not null default true,
  is_hidden boolean not null default false,
  is_system boolean not null default false,
  sort_order integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index categories_workspace_idx on public.categories (workspace_id, sort_order);
create index categories_group_idx on public.categories (group_id);

create table public.budget_months (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  expected_income numeric(14,2) not null default 0 check (expected_income >= 0),
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, month_key, is_demo)
);

create index budget_months_workspace_month_idx on public.budget_months (workspace_id, month_key);

create table public.budget_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  category_id uuid not null references public.categories (id) on delete cascade,
  assigned_amount numeric(14,2) not null default 0 check (assigned_amount >= 0),
  notes text not null default '',
  is_demo boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (workspace_id, month_key, category_id)
);

create index budget_allocations_workspace_month_idx on public.budget_allocations (workspace_id, month_key);
create index budget_allocations_category_idx on public.budget_allocations (category_id);

create table public.budget_targets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  target_type text not null check (target_type in (
    'monthly_spending', 'monthly_savings', 'annual_savings',
    'fixed_by_date', 'weekly_spending', 'custom_recurring', 'emergency_fund'
  )),
  target_amount numeric(14,2) not null check (target_amount > 0),
  target_date date,
  cadence_days integer check (cadence_days is null or cadence_days > 0),
  emergency_months integer check (emergency_months is null or emergency_months > 0),
  is_paused boolean not null default false,
  snoozed_until date,
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id)
);

create index budget_targets_workspace_idx on public.budget_targets (workspace_id);

create table public.budget_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  allocations jsonb not null default '[]'::jsonb,
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index budget_templates_workspace_idx on public.budget_templates (workspace_id);

-- -----------------------------------------------------------------------------
-- 5. Merchants, Recurring Rules, Tags, Goals, Debts, Subscriptions
-- -----------------------------------------------------------------------------
create table public.merchants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  normalized_name text not null,
  default_category_id uuid references public.categories (id) on delete set null,
  default_payment_method text,
  transaction_count integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, normalized_name, is_demo)
);

create index merchants_workspace_idx on public.merchants (workspace_id);
create index merchants_default_cat_idx on public.merchants (default_category_id);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  category_id uuid references public.categories (id) on delete set null,
  target_amount numeric(14,2) not null check (target_amount > 0),
  current_amount numeric(14,2) not null default 0 check (current_amount >= 0),
  target_date date,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  monthly_contribution numeric(14,2) not null default 0 check (monthly_contribution >= 0),
  icon text not null default 'target',
  color text not null default '#15803d',
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index savings_goals_workspace_idx on public.savings_goals (workspace_id);
create index savings_goals_category_idx on public.savings_goals (category_id);

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete set null,
  name text not null,
  debt_type text not null check (debt_type in (
    'personal_loan', 'education_loan', 'home_loan', 'vehicle_loan',
    'credit_card', 'borrowed', 'other'
  )),
  lender text not null default '',
  principal_amount numeric(14,2) not null check (principal_amount > 0),
  outstanding_amount numeric(14,2) not null check (outstanding_amount >= 0),
  interest_rate numeric(6,3) not null default 0 check (interest_rate >= 0 and interest_rate <= 100),
  emi_amount numeric(14,2) not null default 0 check (emi_amount >= 0),
  remaining_tenure_months integer not null default 12 check (remaining_tenure_months >= 0),
  start_date date not null default current_date,
  end_date date,
  custom_priority integer not null default 0,
  notes text not null default '',
  is_archived boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index debts_workspace_idx on public.debts (workspace_id);
create index debts_account_idx on public.debts (account_id);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  amount numeric(14,2) not null check (amount > 0),
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'quarterly', 'yearly')),
  next_due_date date not null,
  account_id uuid references public.accounts (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  payment_method text not null default 'upi',
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  auto_create_reminder boolean not null default true,
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index subscriptions_workspace_idx on public.subscriptions (workspace_id, next_due_date);
create index subscriptions_account_idx on public.subscriptions (account_id);
create index subscriptions_category_idx on public.subscriptions (category_id);

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  rule_kind text not null default 'categorization' check (rule_kind in ('categorization', 'recurring_schedule')),
  match_pattern text not null default '',
  match_type text not null default 'contains' check (match_type in ('contains', 'exact', 'starts_with')),
  suggested_category_id uuid references public.categories (id) on delete set null,
  suggested_payment_method text,
  suggested_tags text[] not null default '{}',
  frequency text check (frequency is null or frequency in ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')),
  next_run_date date,
  amount numeric(14,2) check (amount is null or amount > 0),
  account_id uuid references public.accounts (id) on delete set null,
  tx_type text check (tx_type is null or tx_type in ('expense', 'income', 'transfer')),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index recurring_rules_workspace_idx on public.recurring_rules (workspace_id);
create index recurring_rules_category_idx on public.recurring_rules (suggested_category_id);
create index recurring_rules_account_idx on public.recurring_rules (account_id);

-- -----------------------------------------------------------------------------
-- 6. Transactions, Splits, Tags, Receipts & Linked Contribution/Payment Logs
-- -----------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  type text not null check (type in ('expense', 'income', 'transfer', 'refund')),
  amount numeric(14,2) not null check (amount > 0),
  transaction_date date not null default current_date,
  description text not null default '',
  merchant_id uuid references public.merchants (id) on delete set null,
  merchant_name text not null default '',
  category_id uuid references public.categories (id) on delete set null,
  account_id uuid not null references public.accounts (id) on delete cascade,
  transfer_account_id uuid references public.accounts (id) on delete set null,
  payment_method text not null default 'upi' check (payment_method in (
    'upi', 'cash', 'debit_card', 'credit_card', 'neft', 'rtgs', 'imps', 'netbanking', 'auto_debit', 'other'
  )),
  notes text not null default '',
  is_split boolean not null default false,
  is_recurring boolean not null default false,
  recurring_rule_id uuid references public.recurring_rules (id) on delete set null,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  debt_id uuid references public.debts (id) on delete set null,
  goal_id uuid references public.savings_goals (id) on delete set null,
  is_cleared boolean not null default true,
  is_reconciled boolean not null default false,
  import_hash text,
  is_demo boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transfer_requires_different_accounts check (
    (type <> 'transfer' and transfer_account_id is null) or
    (type = 'transfer' and transfer_account_id is not null and transfer_account_id <> account_id)
  )
);

create index transactions_workspace_date_idx on public.transactions (workspace_id, transaction_date desc) where deleted_at is null;
create index transactions_account_idx on public.transactions (account_id, transaction_date desc) where deleted_at is null;
create index transactions_transfer_account_idx on public.transactions (transfer_account_id) where transfer_account_id is not null and deleted_at is null;
create index transactions_category_idx on public.transactions (category_id, transaction_date desc) where deleted_at is null;
create index transactions_merchant_idx on public.transactions (merchant_id) where merchant_id is not null;
create unique index transactions_import_dedup_idx on public.transactions (workspace_id, import_hash) where import_hash is not null and deleted_at is null;

create table public.transaction_splits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index transaction_splits_workspace_idx on public.transaction_splits (workspace_id);
create index transaction_splits_tx_idx on public.transaction_splits (transaction_id);
create index transaction_splits_category_idx on public.transaction_splits (category_id);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  color text not null default '#52525b',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (workspace_id, name, is_demo)
);

create index tags_workspace_idx on public.tags (workspace_id);

create table public.transaction_tags (
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  primary key (transaction_id, tag_id)
);

create index transaction_tags_tag_idx on public.transaction_tags (tag_id);
create index transaction_tags_workspace_idx on public.transaction_tags (workspace_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  transaction_id uuid references public.transactions (id) on delete set null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0 and file_size <= 5242880),
  extracted_data jsonb,
  created_at timestamptz not null default now()
);

create index receipts_workspace_idx on public.receipts (workspace_id);
create index receipts_tx_idx on public.receipts (transaction_id);
create index receipts_user_idx on public.receipts (user_id);

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  goal_id uuid not null references public.savings_goals (id) on delete cascade,
  transaction_id uuid references public.transactions (id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  contribution_date date not null default current_date,
  note text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index goal_contributions_workspace_idx on public.goal_contributions (workspace_id);
create index goal_contributions_goal_idx on public.goal_contributions (goal_id, contribution_date desc);

create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  debt_id uuid not null references public.debts (id) on delete cascade,
  transaction_id uuid references public.transactions (id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  principal_component numeric(14,2) not null default 0 check (principal_component >= 0),
  interest_component numeric(14,2) not null default 0 check (interest_component >= 0),
  payment_date date not null default current_date,
  note text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index debt_payments_workspace_idx on public.debt_payments (workspace_id);
create index debt_payments_debt_idx on public.debt_payments (debt_id, payment_date desc);

-- -----------------------------------------------------------------------------
-- 7. Investments, Snapshots, Reminders, Challenges & Audit Logs
-- -----------------------------------------------------------------------------
create table public.investment_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete set null,
  name text not null,
  symbol text not null default '',
  asset_class text not null check (asset_class in (
    'stocks', 'mutual_funds', 'etfs', 'gold', 'fixed_deposit',
    'ppf', 'epf', 'nps', 'crypto', 'real_estate', 'other'
  )),
  quantity numeric(18,6) not null default 1 check (quantity >= 0),
  average_buy_price numeric(14,2) not null default 0 check (average_buy_price >= 0),
  current_price numeric(14,2) not null default 0 check (current_price >= 0),
  invested_amount numeric(14,2) not null default 0 check (invested_amount >= 0),
  current_value numeric(14,2) not null default 0 check (current_value >= 0),
  last_valued_at timestamptz not null default now(),
  notes text not null default '',
  is_archived boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index investment_assets_workspace_idx on public.investment_assets (workspace_id);
create index investment_assets_account_idx on public.investment_assets (account_id);

create table public.investment_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  asset_id uuid not null references public.investment_assets (id) on delete cascade,
  type text not null check (type in ('buy', 'sell', 'dividend', 'valuation_update')),
  quantity numeric(18,6) not null default 0 check (quantity >= 0),
  price_per_unit numeric(14,2) not null default 0 check (price_per_unit >= 0),
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  transaction_date date not null default current_date,
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index investment_transactions_workspace_idx on public.investment_transactions (workspace_id);
create index investment_transactions_asset_idx on public.investment_transactions (asset_id, transaction_date desc);

create table public.financial_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  snapshot_date date not null,
  total_assets numeric(14,2) not null default 0,
  total_liabilities numeric(14,2) not null default 0,
  net_worth numeric(14,2) not null default 0,
  liquid_cash numeric(14,2) not null default 0,
  investments_value numeric(14,2) not null default 0,
  monthly_income numeric(14,2) not null default 0,
  monthly_expenses numeric(14,2) not null default 0,
  savings_rate numeric(6,2) not null default 0,
  health_score integer not null default 0 check (health_score between 0 and 100),
  breakdown jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (workspace_id, snapshot_date, is_demo)
);

create index financial_snapshots_workspace_date_idx on public.financial_snapshots (workspace_id, snapshot_date desc);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  title text not null,
  reminder_type text not null default 'bill' check (reminder_type in ('bill', 'subscription', 'emi', 'salary', 'goal', 'budget', 'custom')),
  due_date date not null,
  amount numeric(14,2) check (amount is null or amount >= 0),
  related_id uuid,
  is_completed boolean not null default false,
  is_dismissed boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index reminders_workspace_due_idx on public.reminders (workspace_id, due_date);

create table public.financial_challenges (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null,
  challenge_type text not null check (challenge_type in ('no_spend_day', 'no_shopping_week', 'save_target', 'reduce_category', 'emergency_fund', 'custom')),
  target_amount numeric(14,2),
  target_days integer not null default 7 check (target_days > 0),
  progress_days integer not null default 0 check (progress_days >= 0),
  category_id uuid references public.categories (id) on delete set null,
  start_date date not null default current_date,
  end_date date not null default (current_date + 7),
  status text not null default 'active' check (status in ('active', 'completed', 'failed', 'paused')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index financial_challenges_workspace_idx on public.financial_challenges (workspace_id);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_workspace_created_idx on public.audit_logs (workspace_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 8. Private Per-User AI Settings & Conversations
-- -----------------------------------------------------------------------------
create table public.ai_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  encrypted_api_key text,
  key_last4 text,
  selected_model text not null default 'gemini-2.5-flash',
  is_enabled boolean not null default false,
  total_requests integer not null default 0,
  total_tokens integer not null default 0,
  last_tested_at timestamptz,
  last_test_status text check (last_test_status is null or last_test_status in ('success', 'error', 'untested')),
  last_error text,
  error_logs jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index ai_messages_conv_idx on public.ai_messages (conversation_id, created_at asc);

-- -----------------------------------------------------------------------------
-- 9. Explicit Grants & Revokes (Deny anon on all financial tables)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from public, anon;
revoke all on all sequences in schema public from public, anon;

grant select, insert, update, delete on
  public.profiles,
  public.user_preferences,
  public.workspaces,
  public.workspace_members,
  public.user_invitations,
  public.accounts,
  public.account_balance_history,
  public.category_groups,
  public.categories,
  public.budget_months,
  public.budget_allocations,
  public.budget_targets,
  public.budget_templates,
  public.merchants,
  public.savings_goals,
  public.debts,
  public.subscriptions,
  public.recurring_rules,
  public.transactions,
  public.transaction_splits,
  public.tags,
  public.transaction_tags,
  public.receipts,
  public.goal_contributions,
  public.debt_payments,
  public.investment_assets,
  public.investment_transactions,
  public.financial_snapshots,
  public.reminders,
  public.financial_challenges,
  public.ai_settings,
  public.ai_conversations,
  public.ai_messages
to authenticated;

grant select, insert on public.audit_logs to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Enable RLS & Create Strict Policies on Every Table
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.user_invitations enable row level security;
alter table public.accounts enable row level security;
alter table public.account_balance_history enable row level security;
alter table public.category_groups enable row level security;
alter table public.categories enable row level security;
alter table public.budget_months enable row level security;
alter table public.budget_allocations enable row level security;
alter table public.budget_targets enable row level security;
alter table public.budget_templates enable row level security;
alter table public.merchants enable row level security;
alter table public.savings_goals enable row level security;
alter table public.debts enable row level security;
alter table public.subscriptions enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_splits enable row level security;
alter table public.tags enable row level security;
alter table public.transaction_tags enable row level security;
alter table public.receipts enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.debt_payments enable row level security;
alter table public.investment_assets enable row level security;
alter table public.investment_transactions enable row level security;
alter table public.financial_snapshots enable row level security;
alter table public.reminders enable row level security;
alter table public.financial_challenges enable row level security;
alter table public.audit_logs enable row level security;
alter table public.ai_settings enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

-- Profiles: own profile or fellow workspace members / app owner (for invite list)
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_app_owner())
    or (select private.shares_workspace_with(id))
  );

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- User preferences (strictly private per user)
create policy user_preferences_all on public.user_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Workspaces
create policy workspaces_select on public.workspaces
  for select to authenticated
  using ((select private.can_read_workspace(id)));

create policy workspaces_insert on public.workspaces
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy workspaces_update on public.workspaces
  for update to authenticated
  using ((select private.is_workspace_owner(id)))
  with check ((select private.is_workspace_owner(id)));

create policy workspaces_delete on public.workspaces
  for delete to authenticated
  using ((select private.is_workspace_owner(id)) and kind = 'shared');

-- Workspace members
create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using ((select private.can_read_workspace(workspace_id)));

create policy workspace_members_insert on public.workspace_members
  for insert to authenticated
  with check ((select private.is_workspace_owner(workspace_id)) or user_id = (select auth.uid()) and exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = (select auth.uid())));

create policy workspace_members_update on public.workspace_members
  for update to authenticated
  using ((select private.is_workspace_owner(workspace_id)))
  with check ((select private.is_workspace_owner(workspace_id)));

create policy workspace_members_delete on public.workspace_members
  for delete to authenticated
  using ((select private.is_workspace_owner(workspace_id)) or user_id = (select auth.uid()));

-- User invitations (app owner or shared workspace owner)
create policy user_invitations_select on public.user_invitations
  for select to authenticated
  using (
    (select private.is_app_owner())
    or invited_by = (select auth.uid())
    or (workspace_id is not null and (select private.is_workspace_owner(workspace_id)))
  );

create policy user_invitations_insert on public.user_invitations
  for insert to authenticated
  with check (
    invited_by = (select auth.uid())
    and (
      (select private.is_app_owner())
      or (workspace_id is not null and (select private.is_workspace_owner(workspace_id)))
    )
  );

create policy user_invitations_update on public.user_invitations
  for update to authenticated
  using ((select private.is_app_owner()) or invited_by = (select auth.uid()))
  with check ((select private.is_app_owner()) or invited_by = (select auth.uid()));

create policy user_invitations_delete on public.user_invitations
  for delete to authenticated
  using ((select private.is_app_owner()) or invited_by = (select auth.uid()));

-- Helper macro pattern for all workspace-scoped tables:
-- SELECT: private.can_read_workspace(workspace_id)
-- INSERT/UPDATE/DELETE: private.can_write_workspace(workspace_id)

do $$
declare
  tbl text;
  workspace_tables text[] := array[
    'accounts',
    'account_balance_history',
    'category_groups',
    'categories',
    'budget_months',
    'budget_allocations',
    'budget_targets',
    'budget_templates',
    'merchants',
    'savings_goals',
    'debts',
    'subscriptions',
    'recurring_rules',
    'transactions',
    'transaction_splits',
    'tags',
    'transaction_tags',
    'receipts',
    'goal_contributions',
    'debt_payments',
    'investment_assets',
    'investment_transactions',
    'financial_snapshots',
    'reminders',
    'financial_challenges'
  ];
begin
  foreach tbl in array workspace_tables loop
    execute format('create policy %I on public.%I for select to authenticated using ((select private.can_read_workspace(workspace_id)))', tbl || '_select', tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.can_write_workspace(workspace_id)))', tbl || '_insert', tbl);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)))', tbl || '_update', tbl);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.can_write_workspace(workspace_id)))', tbl || '_delete', tbl);
  end loop;
end $$;

-- Audit logs: append-only per workspace
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using ((select private.can_read_workspace(workspace_id)));

create policy audit_logs_insert on public.audit_logs
  for insert to authenticated
  with check ((select private.can_write_workspace(workspace_id)));

-- Strictly private per-user AI tables
create policy ai_settings_all on public.ai_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy ai_conversations_all on public.ai_conversations
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.can_read_workspace(workspace_id)))
  with check (user_id = (select auth.uid()) and (select private.can_read_workspace(workspace_id)));

create policy ai_messages_all on public.ai_messages
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 11. Storage Bucket for Receipt Attachments (Private)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

create policy receipts_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'receipts'
    and (select private.can_read_workspace(private.safe_uuid((storage.foldername(name))[1])))
  );

create policy receipts_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (select private.can_write_workspace(private.safe_uuid((storage.foldername(name))[1])))
  );

create policy receipts_storage_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'receipts'
    and (select private.can_write_workspace(private.safe_uuid((storage.foldername(name))[1])))
  )
  with check (
    bucket_id = 'receipts'
    and (select private.can_write_workspace(private.safe_uuid((storage.foldername(name))[1])))
  );

create policy receipts_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'receipts'
    and (select private.can_write_workspace(private.safe_uuid((storage.foldername(name))[1])))
  );
