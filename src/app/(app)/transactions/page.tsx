"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { QuickTransactionModal } from "@/components/modals/quick-transaction-modal";
import {
  exportTransactionsToCsv,
  mapCsvRowsToTransactions,
  parseCsvText,
} from "@/lib/finance/csv";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { Transaction } from "@/lib/finance/types";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Download,
  Upload,
  Trash2,
  Copy,
  Pencil,
  Wand2,
  ArrowUpDown,
  Filter,
  Paperclip,
} from "lucide-react";

type GroupBy = "none" | "day" | "week" | "month";
type SortBy = "date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "category";

function getWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  return `Week of ${monday.toISOString().slice(0, 10)}`;
}

export default function TransactionsPage() {
  const {
    transactions,
    accounts,
    categories,
    rules,
    activeWorkspace,
    isDemo,
    fmt,
    fmtDate,
    refreshData,
    canWrite,
  } = useMoney();

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterAccount, setFilterAccount] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterMethod, setFilterMethod] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("date_desc");
  const [groupBy, setGroupBy] = useState<GroupBy>("month");
  const [showFilters, setShowFilters] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [duplicateTx, setDuplicateTx] = useState<Transaction | null>(null);

  // CSV Import state
  const [importOpen, setImportOpen] = useState(false);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [importAccount, setImportAccount] = useState("");
  const [hasHeader, setHasHeader] = useState(true);
  const [dateCol, setDateCol] = useState(0);
  const [descCol, setDescCol] = useState(1);
  const [amountCol, setAmountCol] = useState(2);
  const [importing, setImporting] = useState(false);

  // Smart Rules modal
  const [rulesOpen, setRulesOpen] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [rulePattern, setRulePattern] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("");

  const accountNames = useMemo(() => {
    const m: Record<string, string> = {};
    for (const a of accounts) m[a.id] = a.name;
    return m;
  }, [accounts]);

  const categoryMap = useMemo(() => {
    const m: Record<string, typeof categories[0]> = {};
    for (const c of categories) m[c.id] = c;
    return m;
  }, [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (
        filterAccount !== "all" &&
        tx.account_id !== filterAccount &&
        tx.transfer_account_id !== filterAccount
      ) {
        return false;
      }
      if (filterCategory !== "all") {
        const splitMatch = tx.splits?.some((s) => s.category_id === filterCategory);
        if (tx.category_id !== filterCategory && !splitMatch) return false;
      }
      if (filterMethod !== "all" && tx.payment_method !== filterMethod) return false;
      if (dateFrom && tx.transaction_date < dateFrom) return false;
      if (dateTo && tx.transaction_date > dateTo) return false;
      if (q) {
        const hay = `${tx.description} ${tx.merchant_name} ${tx.notes} ${(tx.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "date_asc") return a.transaction_date.localeCompare(b.transaction_date);
      if (sortBy === "amount_desc") return b.amount - a.amount;
      if (sortBy === "amount_asc") return a.amount - b.amount;
      if (sortBy === "category") {
        const ca = a.category_id ? categoryMap[a.category_id]?.name ?? "" : "";
        const cb = b.category_id ? categoryMap[b.category_id]?.name ?? "" : "";
        return ca.localeCompare(cb);
      }
      return b.transaction_date.localeCompare(a.transaction_date);
    });

    return list;
  }, [
    transactions,
    search,
    filterType,
    filterAccount,
    filterCategory,
    filterMethod,
    dateFrom,
    dateTo,
    sortBy,
    categoryMap,
  ]);

  const grouped = useMemo(() => {
    if (groupBy === "none") return [{ label: "All transactions", items: filtered }];
    const buckets: Record<string, Transaction[]> = {};
    for (const tx of filtered) {
      const key =
        groupBy === "day"
          ? fmtDate(tx.transaction_date)
          : groupBy === "week"
            ? getWeekKey(tx.transaction_date)
            : tx.transaction_date.slice(0, 7);
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(tx);
    }
    return Object.entries(buckets).map(([label, items]) => ({ label, items }));
  }, [filtered, groupBy, fmtDate]);

  const existingHashes = useMemo(() => {
    const s = new Set<string>();
    for (const tx of transactions) {
      if (tx.import_hash) s.add(tx.import_hash);
    }
    return s;
  }, [transactions]);

  const parsedImportPreview = useMemo(() => {
    if (csvRows.length === 0 || !importAccount) return [];
    return mapCsvRowsToTransactions({
      rows: csvRows,
      hasHeader,
      accountId: importAccount,
      mapping: { dateCol, descCol, amountCol },
    });
  }, [csvRows, hasHeader, importAccount, dateCol, descCol, amountCol]);

  async function handleDelete(id: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("delete_transaction_atomic", {
      p_tx_id: id,
      p_hard: isDemo,
    });
    if (error) return toast.error(error.message);
    toast.success("Transaction deleted");
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    refreshData();
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0) return;
    const supabase = createClient();
    for (const id of selectedIds) {
      await supabase.rpc("delete_transaction_atomic", { p_tx_id: id, p_hard: isDemo });
    }
    toast.success(`Deleted ${selectedIds.length} transactions`);
    setSelectedIds([]);
    refreshData();
  }

  async function handleBulkCategorize() {
    if (selectedIds.length === 0 || !bulkCategoryId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("transactions")
      .update({ category_id: bulkCategoryId })
      .in("id", selectedIds)
      .neq("type", "transfer");
    if (error) return toast.error(error.message);
    toast.success(`Updated category for ${selectedIds.length} transactions`);
    setSelectedIds([]);
    refreshData();
  }

  function handleExportCsv() {
    const catNames: Record<string, string> = {};
    for (const c of categories) catNames[c.id] = c.name;
    const csv = exportTransactionsToCsv(filtered, accountNames, catNames);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `money-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} transactions`);
  }

  async function handleImportConfirm() {
    if (!importAccount || parsedImportPreview.length === 0) return;
    const fresh = parsedImportPreview.filter((r) => !existingHashes.has(r.importHash));
    const skipped = parsedImportPreview.length - fresh.length;
    if (fresh.length === 0) {
      toast.info("All rows appear to be duplicates of already-imported transactions.");
      return;
    }

    setImporting(true);
    const supabase = createClient();
    let inserted = 0;
    for (const row of fresh) {
      const { error } = await supabase.rpc("create_transaction_atomic", {
        p_workspace_id: activeWorkspace.id,
        p_type: row.type,
        p_amount: row.amount,
        p_transaction_date: row.date,
        p_description: row.description,
        p_merchant_name: row.merchant,
        p_category_id: null,
        p_account_id: importAccount,
        p_transfer_account_id: null,
        p_payment_method: row.paymentMethod,
        p_notes: row.notes,
        p_is_cleared: true,
        p_is_recurring: false,
        p_import_hash: row.importHash,
        p_is_demo: isDemo,
        p_splits: [],
        p_tag_names: ["csv-import"],
      });
      if (!error) inserted++;
    }
    setImporting(false);
    toast.success(
      `Imported ${inserted} transaction${inserted === 1 ? "" : "s"}${
        skipped > 0 ? ` (${skipped} duplicates skipped)` : ""
      }`
    );
    setImportOpen(false);
    setCsvRows([]);
    refreshData();
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    if (!ruleName.trim() || !rulePattern.trim()) return;
    const supabase = createClient();
    const { error } = await supabase.from("recurring_rules").insert({
      workspace_id: activeWorkspace.id,
      name: ruleName.trim(),
      rule_kind: "categorization",
      match_pattern: rulePattern.trim(),
      match_type: "contains",
      suggested_category_id: ruleCategoryId || null,
      is_demo: isDemo,
    });
    if (error) return toast.error(error.message);
    toast.success("Smart rule created");
    setRuleName("");
    setRulePattern("");
    refreshData();
  }

  async function openReceipt(storagePath: string) {
    const supabase = createClient();
    const { data, error } = await supabase.storage
      .from("receipts")
      .createSignedUrl(storagePath, 60);
    if (error || !data?.signedUrl) {
      toast.error(error?.message ?? "Could not open receipt");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {filtered.length} entries shown · Transfers excluded from spending &amp; income totals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setRulesOpen(true)}>
            <Wand2 className="h-3.5 w-3.5" /> Rules
          </Button>
          {canWrite && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setImportAccount(accounts[0]?.id ?? "");
                setImportOpen(true);
              }}
            >
              <Upload className="h-3.5 w-3.5" /> Import CSV
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          {canWrite && (
            <Button
              size="sm"
              onClick={() => {
                setEditingTx(null);
                setDuplicateTx(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add
            </Button>
          )}
        </div>
      </div>

      {/* Search & Controls Bar */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-3 text-[var(--text-muted)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search merchant, description, notes, or tags..."
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="default"
                onClick={() => setShowFilters((s) => !s)}
              >
                <Filter className="h-4 w-4" /> Filters
              </Button>
              <Select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="w-40"
                aria-label="Sort transactions"
              >
                <option value="date_desc">Newest first</option>
                <option value="date_asc">Oldest first</option>
                <option value="amount_desc">Highest amount</option>
                <option value="amount_asc">Lowest amount</option>
                <option value="category">By category</option>
              </Select>
              <Select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as GroupBy)}
                className="w-36"
                aria-label="Group transactions"
              >
                <option value="month">Group: Month</option>
                <option value="week">Group: Week</option>
                <option value="day">Group: Day</option>
                <option value="none">No grouping</option>
              </Select>
            </div>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <Select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                <option value="all">All types</option>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer">Transfer</option>
                <option value="refund">Refund</option>
              </Select>
              <Select value={filterAccount} onChange={(e) => setFilterAccount(e.target.value)}>
                <option value="all">All accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
              <Select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select value={filterMethod} onChange={(e) => setFilterMethod(e.target.value)}>
                <option value="all">All methods</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="debit_card">Debit card</option>
                <option value="credit_card">Credit card</option>
                <option value="neft">NEFT</option>
                <option value="auto_debit">Auto debit</option>
              </Select>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="From date"
              />
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="To date"
              />
            </div>
          )}

          {selectedIds.length > 0 && canWrite && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs">
              <span className="font-medium">{selectedIds.length} selected</span>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={bulkCategoryId}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  className="h-8 w-44 text-xs"
                >
                  <option value="">Assign category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="secondary" onClick={() => void handleBulkCategorize()}>
                  Apply
                </Button>
                <Button size="sm" variant="destructive" onClick={() => void handleBulkDelete()}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Transactions List */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <ArrowUpDown className="h-8 w-8 mx-auto text-[var(--text-muted)]" />
            <div className="text-sm font-medium">No transactions match your filters</div>
            <p className="text-xs text-[var(--text-muted)]">
              Record an expense, income, or transfer in seconds, or import a bank CSV statement.
            </p>
            {canWrite && (
              <Button
                onClick={() => {
                  setEditingTx(null);
                  setDuplicateTx(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Add transaction
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map((grp) => (
            <Card key={grp.label} className="overflow-hidden">
              <div className="bg-[var(--bg-subtle)] px-5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                <span>{grp.label}</span>
                <span>{grp.items.length} entries</span>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {grp.items.map((tx) => {
                  const cat = tx.category_id ? categoryMap[tx.category_id] : null;
                  const checked = selectedIds.includes(tx.id);
                  const sign =
                    tx.type === "income" || tx.type === "refund"
                      ? 1
                      : tx.type === "expense"
                        ? -1
                        : 0;
                  return (
                    <div
                      key={tx.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3 hover:bg-[var(--bg-subtle)]/40 transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        {canWrite && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                checked ? prev.filter((x) => x !== tx.id) : [...prev, tx.id]
                              )
                            }
                            aria-label={`Select ${tx.description}`}
                            className="mt-1 sm:mt-0 rounded"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium truncate">
                              {tx.merchant_name || tx.description || "Transaction"}
                            </span>
                            {tx.type === "transfer" ? (
                              <Badge tone="neutral">
                                Transfer → {accountNames[tx.transfer_account_id ?? ""] ?? ""}
                              </Badge>
                            ) : tx.is_split ? (
                              <Badge tone="neutral">Split ({tx.splits?.length ?? 0})</Badge>
                            ) : cat ? (
                              <Badge tone="neutral">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: cat.color }}
                                />
                                {cat.name}
                              </Badge>
                            ) : tx.type === "income" ? (
                              <Badge tone="positive">Income</Badge>
                            ) : (
                              <Badge tone="warning">Uncategorized</Badge>
                            )}
                            {(tx.tags ?? []).map((t) => (
                              <span
                                key={t}
                                className="text-[10px] rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--text-muted)]"
                              >
                                #{t}
                              </span>
                            ))}
                            {(tx.receipts ?? []).map((rc) => (
                              <button
                                key={rc.id}
                                type="button"
                                onClick={() => void openReceipt(rc.storage_path)}
                                className="inline-flex items-center gap-1 text-[10px] rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--accent-positive)] hover:underline cursor-pointer"
                              >
                                <Paperclip className="h-2.5 w-2.5" />
                                {rc.file_name}
                              </button>
                            ))}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] mt-0.5 flex flex-wrap gap-x-2">
                            <span>{fmtDate(tx.transaction_date)}</span>
                            <span>·</span>
                            <span>{accountNames[tx.account_id] ?? "Account"}</span>
                            <span>·</span>
                            <span className="uppercase">{tx.payment_method.replace("_", " ")}</span>
                            {tx.description && tx.merchant_name && tx.description !== tx.merchant_name && (
                              <>
                                <span>·</span>
                                <span className="truncate max-w-xs">{tx.description}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0">
                        <span
                          className={`text-sm font-semibold money-num ${
                            tx.type === "income" || tx.type === "refund"
                              ? "text-[var(--accent-positive)]"
                              : tx.type === "transfer"
                                ? "text-[var(--text-secondary)]"
                                : "text-[var(--text-primary)]"
                          }`}
                        >
                          {fmt(sign === 0 ? tx.amount : sign * tx.amount, { showSign: sign !== 0 })}
                        </span>

                        {canWrite && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Edit"
                              onClick={() => {
                                setEditingTx(tx);
                                setDuplicateTx(null);
                                setModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Duplicate"
                              onClick={() => {
                                setEditingTx(null);
                                setDuplicateTx(tx);
                                setModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete"
                              onClick={() => void handleDelete(tx.id)}
                              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--accent-negative-soft)] hover:text-[var(--accent-negative)] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import bank / UPI CSV"
        description="Duplicate rows are automatically detected and skipped."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Target account</Label>
              <Select
                value={importAccount}
                onChange={(e) => setImportAccount(e.target.value)}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Upload CSV file</Label>
              <Input
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const txt = await f.text();
                  setCsvRows(parseCsvText(txt));
                }}
              />
            </div>
          </div>

          {csvRows.length > 0 && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label>Date column</Label>
                  <Select
                    value={String(dateCol)}
                    onChange={(e) => setDateCol(Number(e.target.value))}
                  >
                    {(csvRows[0] ?? []).map((h, i) => (
                      <option key={i} value={i}>
                        Col {i + 1}: {h.slice(0, 20)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Description column</Label>
                  <Select
                    value={String(descCol)}
                    onChange={(e) => setDescCol(Number(e.target.value))}
                  >
                    {(csvRows[0] ?? []).map((h, i) => (
                      <option key={i} value={i}>
                        Col {i + 1}: {h.slice(0, 20)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Amount column</Label>
                  <Select
                    value={String(amountCol)}
                    onChange={(e) => setAmountCol(Number(e.target.value))}
                  >
                    {(csvRows[0] ?? []).map((h, i) => (
                      <option key={i} value={i}>
                        Col {i + 1}: {h.slice(0, 20)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={hasHeader}
                  onChange={(e) => setHasHeader(e.target.checked)}
                />
                First row is header
              </label>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs">
                {parsedImportPreview.slice(0, 20).map((r) => {
                  const isDup = existingHashes.has(r.importHash);
                  return (
                    <div
                      key={r.rowIndex}
                      className={`flex items-center justify-between px-3 py-2 ${isDup ? "opacity-50" : ""}`}
                    >
                      <div className="truncate pr-2">
                        <span className="font-medium">{r.date}</span> · {r.description}
                        {isDup && (
                          <Badge tone="warning" className="ml-2 text-[10px]">
                            Duplicate
                          </Badge>
                        )}
                      </div>
                      <span className="money-num font-medium">{fmt(r.amount)}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-between items-center pt-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {parsedImportPreview.filter((r) => !existingHashes.has(r.importHash)).length} new
                  rows ready to import
                </span>
                <Button disabled={importing} onClick={() => void handleImportConfirm()}>
                  {importing ? "Importing..." : "Import transactions"}
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Smart Categorization Rules Modal */}
      <Modal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title="Smart categorization rules"
        description="Automatically suggest categories whenever a merchant or description matches."
      >
        <div className="space-y-4">
          {canWrite && (
            <form onSubmit={handleAddRule} className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  placeholder="Rule name (e.g. Zomato)"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  required
                />
                <Input
                  placeholder="Contains text (e.g. zomato)"
                  value={rulePattern}
                  onChange={(e) => setRulePattern(e.target.value)}
                  required
                />
              </div>
              <div className="flex gap-2">
                <Select
                  value={ruleCategoryId}
                  onChange={(e) => setRuleCategoryId(e.target.value)}
                >
                  <option value="">Select category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Button type="submit" size="sm">
                  Add rule
                </Button>
              </div>
            </form>
          )}

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {rules.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-4">
                No custom rules yet. Built-in Indian merchant heuristics (Swiggy, BigBasket, BESCOM, Jio, etc.) are always active.
              </p>
            ) : (
              rules.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-[var(--text-muted)]">
                      Matches &ldquo;{r.match_pattern}&rdquo; →{" "}
                      {r.suggested_category_id
                        ? categoryMap[r.suggested_category_id]?.name ?? "Category"
                        : "None"}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      <QuickTransactionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingTx={editingTx}
        duplicateFrom={duplicateTx}
      />
    </div>
  );
}
