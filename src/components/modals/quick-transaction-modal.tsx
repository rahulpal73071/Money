"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { suggestCategoryAndMethod } from "@/lib/finance/rules";
import type { PaymentMethod, Transaction, TransactionType } from "@/lib/finance/types";
import { toast } from "sonner";
import { Plus, Split, Trash2, Upload, Sparkles } from "lucide-react";

const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "debit_card", label: "Debit Card" },
  { value: "credit_card", label: "Credit Card" },
  { value: "neft", label: "NEFT" },
  { value: "imps", label: "IMPS" },
  { value: "rtgs", label: "RTGS" },
  { value: "netbanking", label: "NetBanking" },
  { value: "auto_debit", label: "Auto Debit / Mandate" },
  { value: "other", label: "Other" },
];

export function QuickTransactionModal(props: {
  open: boolean;
  onClose: () => void;
  editingTx?: Transaction | null;
  duplicateFrom?: Transaction | null;
  defaultAccountId?: string;
}) {
  const formKey = `${props.open}-${props.editingTx?.id ?? props.duplicateFrom?.id ?? "new"}-${props.defaultAccountId ?? ""}`;
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      title={props.editingTx ? "Edit transaction" : "Add transaction"}
      description="Fast entry · Transfers never count as expenses or income."
      maxWidth="max-w-xl"
    >
      {props.open && <QuickTransactionForm key={formKey} {...props} />}
    </Modal>
  );
}

function QuickTransactionForm({
  onClose,
  editingTx,
  duplicateFrom,
  defaultAccountId,
}: {
  open: boolean;
  onClose: () => void;
  editingTx?: Transaction | null;
  duplicateFrom?: Transaction | null;
  defaultAccountId?: string;
}) {
  const {
    activeWorkspace,
    userId,
    isDemo,
    accounts,
    categories,
    goals,
    debts,
    rules,
    transactions,
    aiStatus,
    refreshData,
    canWrite,
  } = useMoney();

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.is_archived),
    [accounts]
  );

  const src = editingTx ?? duplicateFrom ?? null;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [type, setType] = useState<TransactionType>(src?.type ?? "expense");
  const [amount, setAmount] = useState(src ? String(src.amount) : "");
  const [date, setDate] = useState(editingTx ? editingTx.transaction_date : todayStr);
  const [description, setDescription] = useState(src?.description ?? "");
  const [merchant, setMerchant] = useState(src?.merchant_name ?? "");
  const [categoryId, setCategoryId] = useState(src?.category_id ?? "");
  const [accountId, setAccountId] = useState(
    src?.account_id ?? defaultAccountId ?? activeAccounts[0]?.id ?? ""
  );
  const [transferAccountId, setTransferAccountId] = useState(
    src?.transfer_account_id ?? activeAccounts[1]?.id ?? ""
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    src?.payment_method ?? "upi"
  );
  const [notes, setNotes] = useState(src?.notes ?? "");
  const [tagsInput, setTagsInput] = useState((src?.tags ?? []).join(", "));
  const [isCleared, setIsCleared] = useState(src?.is_cleared ?? true);
  const [isRecurring, setIsRecurring] = useState(src?.is_recurring ?? false);
  const [goalId, setGoalId] = useState(src?.goal_id ?? "");
  const [debtId, setDebtId] = useState(src?.debt_id ?? "");
  const [isSplit, setIsSplit] = useState(
    Boolean(src?.is_split && (src.splits?.length ?? 0) > 0)
  );
  const [splits, setSplits] = useState<
    Array<{ category_id: string; amount: string; notes: string }>
  >(
    (src?.splits ?? []).map((s) => ({
      category_id: s.category_id,
      amount: String(s.amount),
      notes: s.notes ?? "",
    }))
  );
  const [showMore, setShowMore] = useState(
    Boolean(src?.notes || src?.tags?.length || src?.goal_id || src?.debt_id)
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [nlPrompt, setNlPrompt] = useState("");
  const [nlLoading, setNlLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const suggestion = useMemo(() => {
    if (editingTx || type === "transfer" || categoryId) return null;
    const text = `${merchant} ${description}`.trim();
    if (text.length < 2) return null;
    return suggestCategoryAndMethod({
      text,
      categories,
      rules,
      recentTransactions: transactions,
    });
  }, [editingTx, type, categoryId, merchant, description, categories, rules, transactions]);

  async function handleNaturalLanguageParse() {
    if (!nlPrompt.trim()) return;
    setNlLoading(true);
    try {
      const res = await fetch("/api/ai/parse-transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: nlPrompt.trim(),
          workspaceId: activeWorkspace.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Could not parse transaction");
        return;
      }
      const p = json.parsed;
      if (p.type) setType(p.type);
      if (p.amount) setAmount(String(p.amount));
      if (p.date) setDate(p.date);
      if (p.description) setDescription(p.description);
      if (p.merchant) setMerchant(p.merchant);
      if (p.categoryId) setCategoryId(p.categoryId);
      if (p.paymentMethod) setPaymentMethod(p.paymentMethod);
      if (p.accountId) setAccountId(p.accountId);
      toast.success("Filled fields from AI — review and confirm before saving.");
    } catch {
      toast.error("Failed to connect to AI parser");
    } finally {
      setNlLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite) {
      toast.error("Viewer role cannot modify transactions.");
      return;
    }

    const numAmt = parseFloat(amount);
    if (Number.isNaN(numAmt) || numAmt <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }
    if (!accountId) {
      toast.error("Please select or create an account first.");
      return;
    }
    if (type === "transfer" && (!transferAccountId || transferAccountId === accountId)) {
      toast.error("Select a different destination account for the transfer.");
      return;
    }

    const parsedSplits = isSplit
      ? splits
          .filter((s) => s.category_id && parseFloat(s.amount) > 0)
          .map((s) => ({
            category_id: s.category_id,
            amount: Math.round(parseFloat(s.amount) * 100) / 100,
            notes: s.notes,
          }))
      : [];

    if (isSplit) {
      const splitSum = parsedSplits.reduce((a, b) => a + b.amount, 0);
      if (Math.abs(splitSum - numAmt) > 0.01) {
        toast.error(`Split amounts (${splitSum.toFixed(2)}) must equal ${numAmt.toFixed(2)}.`);
        return;
      }
    }

    const tagNames = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    setSaving(true);
    const supabase = createClient();

    try {
      let txId = editingTx?.id ?? null;

      if (editingTx) {
        const { error } = await supabase.rpc("update_transaction_atomic", {
          p_tx_id: editingTx.id,
          p_type: type,
          p_amount: numAmt,
          p_transaction_date: date,
          p_description: description.trim(),
          p_merchant_name: merchant.trim(),
          p_category_id: type === "transfer" || isSplit ? null : categoryId || null,
          p_account_id: accountId,
          p_transfer_account_id: type === "transfer" ? transferAccountId : null,
          p_payment_method: paymentMethod,
          p_notes: notes.trim(),
          p_is_cleared: isCleared,
          p_splits: parsedSplits,
          p_tag_names: tagNames,
        });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.rpc("create_transaction_atomic", {
          p_workspace_id: activeWorkspace.id,
          p_type: type,
          p_amount: numAmt,
          p_transaction_date: date,
          p_description: description.trim() || merchant.trim() || type,
          p_merchant_name: merchant.trim(),
          p_category_id: type === "transfer" || isSplit ? null : categoryId || null,
          p_account_id: accountId,
          p_transfer_account_id: type === "transfer" ? transferAccountId : null,
          p_payment_method: paymentMethod,
          p_notes: notes.trim(),
          p_is_cleared: isCleared,
          p_is_recurring: isRecurring,
          p_import_hash: null,
          p_is_demo: isDemo,
          p_splits: parsedSplits,
          p_tag_names: tagNames,
          p_goal_id: goalId || null,
          p_debt_id: debtId || null,
        });
        if (error) throw error;
        txId = data;
      }

      if (receiptFile && txId) {
        if (receiptFile.size > 5 * 1024 * 1024) {
          toast.warning("Transaction saved, but receipt exceeded 5MB limit.");
        } else {
          const safeName = receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const storagePath = `${activeWorkspace.id}/${userId}/${Date.now()}_${safeName}`;
          const { error: uploadErr } = await supabase.storage
            .from("receipts")
            .upload(storagePath, receiptFile, { upsert: true });
          if (!uploadErr) {
            await supabase.from("receipts").insert({
              workspace_id: activeWorkspace.id,
              transaction_id: txId,
              user_id: userId,
              storage_path: storagePath,
              file_name: receiptFile.name,
              mime_type: receiptFile.type || "image/jpeg",
              file_size: receiptFile.size,
            });
          } else {
            toast.warning(`Saved transaction, receipt upload skipped: ${uploadErr.message}`);
          }
        }
      }

      toast.success(editingTx ? "Transaction updated" : "Transaction recorded");
      refreshData();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save transaction");
    } finally {
      setSaving(false);
    }
  }

  return activeAccounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-6 text-center space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Add a bank account or cash wallet first
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Every transaction belongs to an account so Money keeps your balances exact.
          </p>
          <Button onClick={onClose} variant="secondary">
            Close and add account
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editingTx && aiStatus.hasKey && aiStatus.isEnabled && (
            <div className="rounded-xl bg-[var(--bg-subtle)] p-2.5 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-positive)] shrink-0" />
              <input
                type="text"
                value={nlPrompt}
                onChange={(e) => setNlPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleNaturalLanguageParse();
                  }
                }}
                placeholder='AI quick-fill: "Spent 450 on dinner yesterday via UPI"'
                className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={nlLoading || !nlPrompt.trim()}
                onClick={handleNaturalLanguageParse}
              >
                {nlLoading ? "..." : "Parse"}
              </Button>
            </div>
          )}

          {/* Type Selector */}
          <div className="grid grid-cols-4 rounded-xl bg-[var(--bg-subtle)] p-1 gap-1">
            {(["expense", "income", "transfer", "refund"] as TransactionType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`rounded-lg py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  type === t
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tx-amount">Amount (₹)</Label>
              <Input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                className="text-lg font-semibold money-num"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
                required
              />
            </div>
            <div>
              <Label htmlFor="tx-date">Date</Label>
              <Input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tx-merchant">Merchant / Payee</Label>
              <Input
                id="tx-merchant"
                placeholder={type === "income" ? "Employer / Source" : "e.g. Swiggy, BigBasket"}
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="tx-desc">Description</Label>
              <Input
                id="tx-desc"
                placeholder="Short note (e.g. Weekly groceries)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tx-account">
                {type === "transfer" ? "From account" : "Account"}
              </Label>
              <Select
                id="tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                required
              >
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.type.replace("_", " ")})
                  </option>
                ))}
              </Select>
            </div>

            {type === "transfer" ? (
              <div>
                <Label htmlFor="tx-dest">To account</Label>
                <Select
                  id="tx-dest"
                  value={transferAccountId}
                  onChange={(e) => setTransferAccountId(e.target.value)}
                  required
                >
                  <option value="">Select destination...</option>
                  {activeAccounts
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.type.replace("_", " ")})
                      </option>
                    ))}
                </Select>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="tx-cat" className="mb-0">
                    Category
                  </Label>
                  {type !== "income" && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplit((v) => !v);
                        if (!isSplit && splits.length === 0) {
                          setSplits([
                            { category_id: categoryId || categories[0]?.id || "", amount: amount || "", notes: "" },
                            { category_id: categories[1]?.id || categories[0]?.id || "", amount: "", notes: "" },
                          ]);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Split className="h-3 w-3" />
                      {isSplit ? "Single category" : "Split"}
                    </button>
                  )}
                </div>
                {!isSplit ? (
                  <Select
                    id="tx-cat"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    <option value="">
                      {type === "income" ? "Ready to Assign (Inflow)" : "Uncategorized"}
                    </option>
                    {categories
                      .filter((c) => !c.is_hidden)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </Select>
                ) : (
                  <div className="text-xs text-[var(--text-muted)] pt-2">
                    Split across {splits.length} categories below
                  </div>
                )}
              </div>
            )}
          </div>

          {suggestion?.categoryId && !categoryId && type !== "transfer" && !isSplit && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Suggested:{" "}
                <strong className="text-[var(--text-primary)]">
                  {categories.find((c) => c.id === suggestion.categoryId)?.name}
                </strong>{" "}
                ({suggestion.source})
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setCategoryId(suggestion.categoryId!);
                  if (suggestion.paymentMethod) setPaymentMethod(suggestion.paymentMethod);
                }}
              >
                Apply
              </Button>
            </div>
          )}

          {isSplit && type !== "transfer" && (
            <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3 bg-[var(--bg-subtle)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Split lines</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setSplits((prev) => [
                      ...prev,
                      { category_id: categories[0]?.id ?? "", amount: "", notes: "" },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add line
                </Button>
              </div>
              {splits.map((sp, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <Select
                      value={sp.category_id}
                      onChange={(e) => {
                        const next = [...splits];
                        next[idx].category_id = e.target.value;
                        setSplits(next);
                      }}
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="col-span-4">
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Amount"
                      value={sp.amount}
                      onChange={(e) => {
                        const next = [...splits];
                        next[idx].amount = e.target.value;
                        setSplits(next);
                      }}
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-negative)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tx-pm">Payment method</Label>
              <Select
                id="tx-pm"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="tx-tags">Tags (comma separated)</Label>
              <Input
                id="tx-tags"
                placeholder="e.g. tax-deductible, work"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMore((s) => !s)}
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {showMore ? "Hide optional details" : "+ Notes, receipt image, goal/debt link"}
          </button>

          {showMore && (
            <div className="space-y-3 pt-1 border-t border-[var(--border-subtle)]">
              <div>
                <Label htmlFor="tx-notes">Notes</Label>
                <Textarea
                  id="tx-notes"
                  rows={2}
                  placeholder="Optional details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {!editingTx && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="tx-goal">Link to savings goal</Label>
                    <Select
                      id="tx-goal"
                      value={goalId}
                      onChange={(e) => setGoalId(e.target.value)}
                    >
                      <option value="">None</option>
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="tx-debt">Link to debt / loan EMI</Label>
                    <Select
                      id="tx-debt"
                      value={debtId}
                      onChange={(e) => setDebtId(e.target.value)}
                    >
                      <option value="">None</option>
                      {debts
                        .filter((d) => !d.is_archived)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                    </Select>
                  </div>
                </div>
              )}

              <div>
                <Label htmlFor="tx-receipt">Receipt attachment (max 5MB)</Label>
                <label className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-2.5 text-xs text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--bg-subtle)]">
                  <Upload className="h-4 w-4" />
                  <span>{receiptFile ? receiptFile.name : "Upload receipt image or PDF"}</span>
                  <input
                    id="tx-receipt"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              <div className="flex items-center gap-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCleared}
                    onChange={(e) => setIsCleared(e.target.checked)}
                    className="rounded"
                  />
                  Cleared
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="rounded"
                  />
                  Mark as recurring
                </label>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
            <Badge tone="neutral">Shortcut: press N anywhere</Badge>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !canWrite}>
                {saving ? "Saving..." : editingTx ? "Save changes" : "Save transaction"}
              </Button>
            </div>
          </div>
        </form>
      );
}
