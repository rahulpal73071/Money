"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { QuickTransactionModal } from "@/components/modals/quick-transaction-modal";
import type { Account, AccountType } from "@/lib/finance/types";
import { toast } from "sonner";
import {
  Plus,
  Landmark,
  Wallet,
  CreditCard,
  TrendingUp,
  CheckCircle2,
  Archive,
  ArrowLeftRight,
  Pencil,
  History,
} from "lucide-react";

const ACCOUNT_TYPES: Array<{ value: AccountType; label: string; budgetDefault: boolean }> = [
  { value: "savings", label: "Savings Account", budgetDefault: true },
  { value: "current", label: "Current Account", budgetDefault: true },
  { value: "cash", label: "Cash Wallet", budgetDefault: true },
  { value: "credit_card", label: "Credit Card", budgetDefault: true },
  { value: "digital_wallet", label: "Digital Wallet (UPI/Paytm)", budgetDefault: true },
  { value: "fixed_deposit", label: "Fixed Deposit (FD)", budgetDefault: false },
  { value: "recurring_deposit", label: "Recurring Deposit (RD)", budgetDefault: false },
  { value: "investment", label: "Investment Account", budgetDefault: false },
  { value: "loan", label: "Loan Account", budgetDefault: false },
  { value: "other_asset", label: "Other Asset", budgetDefault: false },
];

export default function AccountsPage() {
  const {
    accounts,
    transactions,
    activeWorkspace,
    userId,
    isDemo,
    fmt,
    fmtDate,
    refreshData,
    canWrite,
    activeMonthKey,
  } = useMoney();

  const [showArchived, setShowArchived] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [reconcileTarget, setReconcileTarget] = useState<Account | null>(null);
  const [reconcileValue, setReconcileValue] = useState("");
  const [reconcileNote, setReconcileNote] = useState("");
  const [historyAcc, setHistoryAcc] = useState<Account | null>(null);
  const [historyRows, setHistoryRows] = useState<
    Array<{ id: string; balance: number; recorded_at: string; source: string; note: string }>
  >([]);
  const [txModalAccount, setTxModalAccount] = useState<string | undefined>(undefined);
  const [txModalOpen, setTxModalOpen] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("savings");
  const [institution, setInstitution] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [creditLimit, setCreditLimit] = useState("");
  const [isBudgetAccount, setIsBudgetAccount] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const visibleAccounts = useMemo(
    () => accounts.filter((a) => (showArchived ? true : !a.is_archived)),
    [accounts, showArchived]
  );

  const accountMonthlyActivity = useMemo(() => {
    const map: Record<string, { inflow: number; outflow: number; count: number }> = {};
    for (const tx of transactions) {
      if (!tx.transaction_date.startsWith(activeMonthKey)) continue;
      if (!map[tx.account_id]) map[tx.account_id] = { inflow: 0, outflow: 0, count: 0 };
      map[tx.account_id].count++;
      if (tx.type === "income" || tx.type === "refund") {
        map[tx.account_id].inflow += tx.amount;
      } else {
        map[tx.account_id].outflow += tx.amount;
      }
      if (tx.type === "transfer" && tx.transfer_account_id) {
        if (!map[tx.transfer_account_id]) {
          map[tx.transfer_account_id] = { inflow: 0, outflow: 0, count: 0 };
        }
        map[tx.transfer_account_id].count++;
        map[tx.transfer_account_id].inflow += tx.amount;
      }
    }
    return map;
  }, [transactions, activeMonthKey]);

  const totals = useMemo(() => {
    const active = accounts.filter((a) => !a.is_archived);
    const cash = active
      .filter((a) => ["savings", "current", "cash", "digital_wallet"].includes(a.type))
      .reduce((s, a) => s + a.current_balance, 0);
    const creditAndLoans = active
      .filter((a) => a.current_balance < 0)
      .reduce((s, a) => s + Math.abs(a.current_balance), 0);
    const trackingAssets = active
      .filter((a) => ["fixed_deposit", "recurring_deposit", "investment", "other_asset"].includes(a.type))
      .reduce((s, a) => s + Math.max(0, a.current_balance), 0);
    return { cash, creditAndLoans, trackingAssets };
  }, [accounts]);

  function openNew() {
    setEditing(null);
    setName("");
    setType("savings");
    setInstitution("");
    setOpeningBalance("0");
    setCreditLimit("");
    setIsBudgetAccount(true);
    setNotes("");
    setFormOpen(true);
  }

  function openEdit(acc: Account) {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setInstitution(acc.institution);
    setOpeningBalance(String(acc.opening_balance));
    setCreditLimit(acc.credit_limit ? String(acc.credit_limit) : "");
    setIsBudgetAccount(acc.is_budget_account);
    setNotes(acc.notes);
    setFormOpen(true);
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite) {
      toast.error("Viewer role cannot modify accounts.");
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const openBal = parseFloat(openingBalance) || 0;
    const credLim = creditLimit ? parseFloat(creditLimit) : null;

    try {
      if (editing) {
        const diff = openBal - editing.opening_balance;
        const { error } = await supabase
          .from("accounts")
          .update({
            name: name.trim(),
            type,
            institution: institution.trim(),
            opening_balance: openBal,
            current_balance: editing.current_balance + diff,
            credit_limit: credLim,
            is_budget_account: isBudgetAccount,
            notes: notes.trim(),
          })
          .eq("id", editing.id);
        if (error) throw error;
        toast.success("Account updated");
      } else {
        const { data, error } = await supabase
          .from("accounts")
          .insert({
            workspace_id: activeWorkspace.id,
            user_id: userId,
            name: name.trim(),
            type,
            institution: institution.trim(),
            currency: activeWorkspace.currency || "INR",
            opening_balance: openBal,
            current_balance: openBal,
            credit_limit: credLim,
            is_budget_account: isBudgetAccount,
            is_demo: isDemo,
            notes: notes.trim(),
            sort_order: accounts.length + 1,
          })
          .select("id")
          .single();
        if (error) throw error;

        if (data) {
          await supabase.from("account_balance_history").insert({
            workspace_id: activeWorkspace.id,
            account_id: data.id,
            balance: openBal,
            source: "opening",
            note: "Opening balance",
            is_demo: isDemo,
            created_by: userId,
          });
        }
        toast.success("Account created");
      }
      setFormOpen(false);
      refreshData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save account");
    } finally {
      setSaving(false);
    }
  }

  async function handleReconcile(e: React.FormEvent) {
    e.preventDefault();
    if (!reconcileTarget) return;
    const actual = parseFloat(reconcileValue);
    if (Number.isNaN(actual)) {
      toast.error("Enter a valid numeric balance.");
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("reconcile_account_atomic", {
      p_account_id: reconcileTarget.id,
      p_actual_balance: actual,
      p_note: reconcileNote.trim() || "Manual reconciliation",
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Account reconciled and balance updated");
    setReconcileTarget(null);
    refreshData();
  }

  async function toggleArchive(acc: Account) {
    const supabase = createClient();
    const { error } = await supabase
      .from("accounts")
      .update({ is_archived: !acc.is_archived })
      .eq("id", acc.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(acc.is_archived ? "Account restored" : "Account archived");
    refreshData();
  }

  async function openHistory(acc: Account) {
    setHistoryAcc(acc);
    const supabase = createClient();
    const { data } = await supabase
      .from("account_balance_history")
      .select("id, balance, recorded_at, source, note")
      .eq("account_id", acc.id)
      .order("recorded_at", { ascending: false })
      .limit(30);
    setHistoryRows(
      (data ?? []).map((r) => ({ ...r, balance: Number(r.balance) }))
    );
  }

  const getIcon = (t: AccountType) => {
    if (t === "credit_card") return <CreditCard className="h-4 w-4 text-[var(--accent-negative)]" />;
    if (t === "cash" || t === "digital_wallet") return <Wallet className="h-4 w-4 text-[var(--accent-positive)]" />;
    if (t === "investment") return <TrendingUp className="h-4 w-4 text-[var(--accent-positive)]" />;
    return <Landmark className="h-4 w-4 text-[var(--text-secondary)]" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Accounts</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Manual account management &amp; CSV-first architecture · Balances stay exact via atomic transactions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowArchived((s) => !s)}
          >
            {showArchived ? "Hide archived" : "Show archived"}
          </Button>
          {canWrite && (
            <Button size="sm" onClick={openNew}>
              <Plus className="h-4 w-4" />
              Add account
            </Button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Liquid Cash &amp; Bank</CardDescription>
            <CardTitle className="text-xl money-num text-[var(--accent-positive)]">
              {fmt(totals.cash)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Savings, current, cash wallets &amp; digital wallets
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Tracking Assets (FD / Investments)</CardDescription>
            <CardTitle className="text-xl money-num">{fmt(totals.trackingAssets)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Long-term accounts kept separate from spendable cash
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Card &amp; Loan Balances</CardDescription>
            <CardTitle className="text-xl money-num text-[var(--accent-negative)]">
              {fmt(-totals.creditAndLoans)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Negative balances representing outstanding dues
          </CardContent>
        </Card>
      </div>

      {visibleAccounts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <Landmark className="h-8 w-8 mx-auto text-[var(--text-muted)]" />
            <div className="text-sm font-medium">No accounts added yet</div>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Add your primary bank account, cash wallet, or credit card with its current balance to begin budgeting and tracking transactions.
            </p>
            {canWrite && (
              <Button onClick={openNew}>
                <Plus className="h-4 w-4" />
                Add your first account
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleAccounts.map((acc) => {
            const act = accountMonthlyActivity[acc.id] ?? { inflow: 0, outflow: 0, count: 0 };
            const utilization =
              acc.type === "credit_card" && acc.credit_limit && acc.credit_limit > 0
                ? Math.min(100, Math.round((Math.abs(Math.min(0, acc.current_balance)) / acc.credit_limit) * 100))
                : null;

            return (
              <Card key={acc.id} className={acc.is_archived ? "opacity-60" : ""}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center shrink-0">
                        {getIcon(acc.type)}
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="truncate">{acc.name}</CardTitle>
                        <CardDescription className="truncate">
                          {acc.institution ? `${acc.institution} · ` : ""}
                          {acc.type.replace("_", " ")}
                        </CardDescription>
                      </div>
                    </div>
                    <Badge tone={acc.is_budget_account ? "positive" : "neutral"}>
                      {acc.is_budget_account ? "On-budget" : "Tracking"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <div
                      className={`text-2xl font-semibold money-num ${
                        acc.current_balance < 0
                          ? "text-[var(--accent-negative)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {fmt(acc.current_balance)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center justify-between">
                      <span>Opening: {fmt(acc.opening_balance)}</span>
                      {acc.last_reconciled_at && (
                        <span>Reconciled {fmtDate(acc.last_reconciled_at)}</span>
                      )}
                    </div>
                  </div>

                  {utilization !== null && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                        <span>Credit utilization</span>
                        <span className="money-num">{utilization}% of {fmt(acc.credit_limit ?? 0)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            utilization > 50 ? "bg-[var(--accent-negative)]" : "bg-[var(--accent-positive)]"
                          }`}
                          style={{ width: `${utilization}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-subtle)] p-2.5 text-center text-xs">
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Month In</div>
                      <div className="font-medium money-num text-[var(--accent-positive)]">
                        {fmt(act.inflow, { compact: true })}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Month Out</div>
                      <div className="font-medium money-num">
                        {fmt(act.outflow, { compact: true })}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Txns</div>
                      <div className="font-medium money-num">{act.count}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {canWrite && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setTxModalAccount(acc.id);
                            setTxModalOpen(true);
                          }}
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          Record
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setReconcileTarget(acc);
                            setReconcileValue(String(acc.current_balance));
                            setReconcileNote("");
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Reconcile
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(acc)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void toggleArchive(acc)}
                          title={acc.is_archived ? "Restore" : "Archive"}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => void openHistory(acc)}>
                      <History className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Account Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit account" : "Add account"}
        description="On-budget accounts feed your Ready to Assign cash pool."
      >
        <form onSubmit={handleSaveAccount} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Account name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. HDFC Savings"
                required
              />
            </div>
            <div>
              <Label>Account type</Label>
              <Select
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as AccountType;
                  setType(nextType);
                  const found = ACCOUNT_TYPES.find((x) => x.value === nextType);
                  if (found && !editing) setIsBudgetAccount(found.budgetDefault);
                }}
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Bank / Institution</Label>
              <Input
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g. ICICI, SBI, Zerodha"
              />
            </div>
            <div>
              <Label>Opening balance (negative for credit card/loan)</Label>
              <Input
                type="number"
                step="0.01"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                required
              />
            </div>
          </div>

          {type === "credit_card" && (
            <div>
              <Label>Credit limit (optional)</Label>
              <Input
                type="number"
                step="0.01"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="e.g. 150000"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isBudgetAccount}
              onChange={(e) => setIsBudgetAccount(e.target.checked)}
            />
            <span>Include in monthly Zero-Based Budget pool (On-budget)</span>
          </label>

          <div>
            <Label>Notes</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional account notes or last 4 digits"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save changes" : "Create account"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reconcile Modal */}
      <Modal
        open={Boolean(reconcileTarget)}
        onClose={() => setReconcileTarget(null)}
        title={`Reconcile ${reconcileTarget?.name ?? ""}`}
        description="Compare Money's ledger with your actual bank statement balance."
      >
        <form onSubmit={handleReconcile} className="space-y-4">
          <div className="rounded-xl bg-[var(--bg-subtle)] p-3 flex justify-between text-xs">
            <span className="text-[var(--text-muted)]">Current balance in Money</span>
            <span className="font-semibold money-num">
              {reconcileTarget ? fmt(reconcileTarget.current_balance) : ""}
            </span>
          </div>
          <div>
            <Label>Actual current balance from statement</Label>
            <Input
              type="number"
              step="0.01"
              value={reconcileValue}
              onChange={(e) => setReconcileValue(e.target.value)}
              required
            />
          </div>
          <div>
            <Label>Reconciliation note</Label>
            <Input
              value={reconcileNote}
              onChange={(e) => setReconcileNote(e.target.value)}
              placeholder="e.g. Monthly statement match"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setReconcileTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="positive" disabled={saving}>
              {saving ? "Reconciling..." : "Confirm balance"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* History Modal */}
      <Modal
        open={Boolean(historyAcc)}
        onClose={() => setHistoryAcc(null)}
        title={`Balance history · ${historyAcc?.name ?? ""}`}
      >
        {historyRows.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-6 text-center">
            No balance history entries yet.
          </p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {historyRows.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-medium capitalize">{h.source}</div>
                  <div className="text-[var(--text-muted)]">
                    {h.note || fmtDate(h.recorded_at)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold money-num">{fmt(h.balance)}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {fmtDate(h.recorded_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <QuickTransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        defaultAccountId={txModalAccount}
      />
    </div>
  );
}
