# Money — Personal Finance OS

> **Every rupee has a purpose.**

**Money** is a private, production-grade personal finance operating system built for up to **5 users** (owner + invited family/household members). Designed with calm, minimalist clarity inspired by YNAB, Monarch Money, Copilot, Linear, and Apple, Money combines an exact **zero-based budgeting engine**, multi-account ledger, India-first defaults (`₹`, Lakhs/Crores, April–March FY, UPI/NEFT/IMPS/Cards), loan amortization & Snowball/Avalanche calculators, investment net-worth tracking, and a privacy-first **Google Gemini AI** assistant.

---

## Architecture & Free-First Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Framer Motion, `cmdk`, `sonner`
- **Calculation Math:** `decimal.js` (exact decimal arithmetic — zero IEEE-754 floating-point drift)
- **Backend & Database:** Next.js Route Handlers + Supabase PostgreSQL 17 (`NUMERIC(14,2)` monetary columns, atomic PL/pgSQL RPCs, strict Row Level Security, private `receipts` storage bucket)
- **Authentication:** Supabase Auth (`@supabase/ssr` + Next.js `proxy.ts` with `getClaims()`) + Postgres trigger enforcing **max 5 users** and **invite-only registration** after Owner setup
- **AI:** Official `@google/genai` SDK running strictly server-side with **AES-256-GCM encrypted** per-user Gemini API keys
- **Hosting:** Vercel Hobby (Frontend + Node.js Serverless/Fluid Compute) + Supabase Free

---

## Complete Feature Checklist

- **Overview Dashboard (`/overview`)**
  - Top cards: Total Net Worth, Account Balance, Monthly Income, Monthly Expenses, Savings, Budget Remaining
  - Date filters: This week, This month, Last month, Last 3 months, Last 6 months, This financial year, Custom range
  - Customizable widget layout (show/hide/reorder saved to `user_preferences`)
  - Interactive Recharts (Income vs Expenses, Spending & Savings Trend, Category Breakdown)
  - Transparent Financial Health Score (0–100 across 5 weighted pillars + explicit credit-score disclaimer)
  - Rule-based Spending Intelligence (works even without an AI key)
- **Zero-Based Budgeting (`/budget`)**
  - Ready to Assign counter (`₹0` when every rupee has a job)
  - Category groups, unlimited categories, custom colors, reordering, carry-forward toggles
  - Inline allocation editing, Move Money atomic RPC, Duplicate Previous Month, Budget Templates
  - 7 Smart Target types (`monthly_spending`, `monthly_savings`, `annual_savings`, `fixed_by_date`, `weekly_spending`, `custom_recurring`, `emergency_fund`) with pause & snooze
  - Non-destructive **Plan Reset Simulator** before committing changes
- **Transactions (`/transactions`)**
  - Expense, Income, Transfer, Refund, Split transactions, Tags, Notes, Receipt attachments (private Supabase Storage bucket)
  - Search, advanced multi-field filtering, sorting, grouping by Day/Week/Month, Bulk Categorize, Bulk Delete
  - Safe CSV Export (formula-injection escaped) & flexible CSV Import with deterministic duplicate detection (`import_hash`)
  - Smart Categorization Rules + India-first merchant heuristics
  - Global keyboard shortcuts: `N` for Quick Add, `Ctrl+K` / `Cmd+K` for Command Palette
- **Accounts (`/accounts`)**
  - 10 account types (Savings, Current, Cash, Credit Card, Digital Wallet, FD, RD, Investment, Loan, Other Asset)
  - On-budget vs Tracking separation, credit utilization bar, balance history, atomic reconciliation (`reconcile_account_atomic`)
  - Honest manual & CSV-first architecture (no fake bank scraping)
- **Goals & Challenges (`/goals`)**
  - Savings goals with target recommendations, milestones, pause/resume, and contribution logs
  - Financial challenges (No-spend day, No shopping week, Save target, Reduce delivery)
- **Reports, Calendar & What-If Simulator (`/reports`)**
  - 12-month cash flow, Category-wise & Merchant-wise spending, printable reports, CSV export
  - Financial Calendar (bills, EMIs, salary expectations, subscription renewals, goal deadlines)
  - What-If Simulator (extra savings, income %, big purchase, loan prepayment projections)
- **Debts & Loans (`/debts`)**
  - Standard EMI calculator, full amortization schedule, early repayment / extra payment comparison
  - Debt Snowball, Debt Avalanche, and Custom Priority simulators with explicit assumptions
- **Subscriptions & Bills (`/subscriptions`)**
  - Monthly & annual normalized cost, status controls, one-click Pay & Advance renewal, free in-app reminders
- **Investments & Net Worth (`/investments`)**
  - Manual holdings across Stocks, Mutual Funds, ETFs, Gold/SGB, FD, PPF, EPF, NPS, Crypto, Real Estate
  - Portfolio allocation donut chart, unrealized gain/loss, manual valuation updates, CSV import
- **Gemini AI Assistant (`/assistant`)**
  - Persistent Financial Chat grounded strictly in verified ledger JSON (never fabricates numbers)
  - Natural Language Transaction Entry inside Quick Add (`"Spent 450 on dinner yesterday via UPI"`)
  - Editable AI Zero-Based Budget Planner
  - AI Financial Reports (Weekly, Monthly, Spending Intelligence, Savings Insights, Cash-Flow Scenarios)
  - Multimodal AI Receipt Reader (extracts merchant, date, total & line items with confirmation step)
- **Multi-User & Settings (`/settings`)**
  - Owner-invited accounts (hard DB cap of 5 users), Shared Household Workspaces (`owner`, `editor`, `viewer`) strictly isolated from personal finances
  - Privacy Mode (one-click amount masking), Light (warm off-white) & Dark modes
  - Onboarding Wizard + isolated Demo Data Mode (`is_demo = true`)
  - Full JSON Workspace Backup & Restore

---

## Database Schema & Migrations

Migrations live in `supabase/migrations/`:

1. `202612280001_initial_schema.sql` — 33 normalized PostgreSQL tables (`profiles`, `user_preferences`, `workspaces`, `workspace_members`, `user_invitations`, `accounts`, `account_balance_history`, `category_groups`, `categories`, `budget_months`, `budget_allocations`, `budget_targets`, `budget_templates`, `merchants`, `savings_goals`, `debts`, `subscriptions`, `recurring_rules`, `transactions`, `transaction_splits`, `tags`, `transaction_tags`, `receipts`, `goal_contributions`, `debt_payments`, `investment_assets`, `investment_transactions`, `financial_snapshots`, `reminders`, `financial_challenges`, `audit_logs`, `ai_settings`, `ai_conversations`, `ai_messages`), `private` schema security-definer helpers, strict RLS policies, `anon` privilege revokes, and private `receipts` Storage bucket.
2. `202612280002_auth_and_atomic_rpcs.sql` — `seed_workspace_indian_categories`, atomic `create_transaction_atomic`, `update_transaction_atomic`, `delete_transaction_atomic`, `reconcile_account_atomic`, `move_budget_money`, `add_existing_user_to_workspace`, and `seed_demo_workspace_data` / `clear_demo_workspace_data`.
3. `202612280003_advisor_hardening_and_indexes.sql` — Moves `handle_new_user()` into `private` schema and adds covering indexes on all foreign keys.
4. `202612280004_fix_handle_new_user_record.sql` — Ensures clean initial owner bootstrap row handling in `private.handle_new_user()`.
5. `202612280005_update_default_gemini_model.sql` — Updates default `ai_settings.selected_model` to `gemini-3.5-flash-lite` for current Gemini API keys.

---

## Local Setup Instructions

1. **Clone & Install:**
   ```bash
   git clone https://github.com/rahulpal73071/Money.git
   cd Money
   npm install
   ```

2. **Configure Environment Variables:**
   Copy `.env.example` to `.env.local` and fill in your values:
   ```bash
   cp .env.example .env.local
   ```
   Generate a 32-byte encryption secret for `APP_ENCRYPTION_KEY`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

3. **Run Locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Run Tests & Verification:**
   ```bash
   npm test
   npm run typecheck
   npm run lint
   npm run build
   ```

---

## Admin & Multi-User Setup (Max 5 Users)

1. **First User (Owner):** When the database has `0` users, the first person to register via `/login` (**Setup / Invite** tab) automatically claims `app_role = 'owner'`.
2. **Email Confirmation Setup (Supabase Dashboard):**
   - In **Authentication → Email Templates → Confirm signup**, set the link to:
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - In **Authentication → URL Configuration**, add your Vercel production URL and `http://localhost:3000` to **Redirect URLs** and set **Site URL** to your deployed app URL.
   - *Tip for small private groups on Supabase Free:* Because Supabase Free's built-in email provider has strict hourly rate limits, you can optionally toggle off **Confirm email** under **Authentication → Providers → Email** if you want instant owner/invitee signups without SMTP setup.
3. **Inviting Family / Household Members (2–5):**
   - Go to **Settings → Private Users & Shared Household Workspaces**.
   - Enter the invitee's email and click **Create invite** (copy the link or tell them to register on `/login` with that exact email).
   - Uninvited signups and any 6th account are rejected at the PostgreSQL trigger level (`private.handle_new_user()`).
4. **Shared Household Budgets:**
   - Create a shared workspace in **Settings**, then add an already-registered user by email with `editor` or `viewer` role. Personal workspaces remain strictly private.

---

## Google Gemini API Configuration

1. Obtain a free or pay-as-you-go API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. In Money, navigate to **Settings → Google Gemini AI Configuration**.
3. Paste your key (`AIza...` or `AQ....`), select a Gemini model (default: `gemini-3.5-flash-lite`, or click **Detect models** / enter any model ID), toggle **Enable AI**, and click **Test connection** → **Save key**.
4. **Security guarantees:**
   - Keys are encrypted on the server using AES-256-GCM (`APP_ENCRYPTION_KEY`) before saving to `ai_settings.encrypted_api_key`.
   - Full keys are never sent back to the browser, never stored in `localStorage`, never committed to Git, and automatically redacted from error logs.
   - You can replace or delete your key at any time. All non-AI features of Money work normally without a key.

---

## Backup & Restore Instructions

- **Full JSON Backup:** Go to **Settings → Backup, Restore & Deletion → Download JSON backup**. This exports your accounts, categories, allocations, targets, transactions, goals, debts, subscriptions, and investments cleanly.
- **CSV Export / Import:** Use **Transactions → Export CSV** for spreadsheet-safe backups and **Transactions → Import CSV** (or **Investments → CSV import**) to bring in bank/broker statements with duplicate detection.
- **Restore:** Upload a previously exported Money `.json` backup file in **Settings → Restore JSON**.

---

## Free-Tier Limitations & Recovery

- **Supabase Free Plan:**
  - Limited to **2 active free projects** across organizations you own/administer (paused projects do not count).
  - **Inactivity Pausing:** Supabase automatically pauses Free projects after **7 days** of insufficient database/API activity and emails a warning beforehand.
  - **Free Recovery Procedure:** Open the [Supabase Dashboard](https://supabase.com/dashboard), select your organization and the paused `Money` project, and click **Resume project**. Your schema and data remain intact and restore within a couple of minutes (available for up to 1 year after pausing).
  - Built-in Auth email sending has low hourly rate limits on the free tier.
- **Vercel Hobby Plan:**
  - Strictly limited to **personal, non-commercial use** (which matches this private max-5-user personal finance app; commercial SaaS use is prohibited on Hobby).
  - Serverless/Fluid Compute function payloads are limited to 4.5 MB (receipt uploads go directly to private Supabase Storage capped at 5 MB).
  - Free `.vercel.app` domain is provided automatically — no paid custom domain required.
