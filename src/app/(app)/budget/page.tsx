"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { computeBudgetMonthSnapshot } from "@/lib/finance/budget-engine";
import { addMonthsToKey, formatMonthLabel } from "@/lib/finance/currency";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { BudgetStatus, BudgetTarget, Category, TargetType } from "@/lib/finance/types";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowRightLeft,
  Copy,
  Target,
  Sparkles,
  RotateCcw,
  Bookmark,
  ArrowUp,
  ArrowDown,
  Pencil,
} from "lucide-react";

const STATUS_BADGE: Record<BudgetStatus, { label: string; tone: "positive" | "warning" | "negative" | "neutral" }> = {
  fully_funded: { label: "Fully funded", tone: "positive" },
  partially_funded: { label: "Partially funded", tone: "warning" },
  underfunded: { label: "Underfunded", tone: "warning" },
  overspent: { label: "Overspent", tone: "negative" },
  no_target: { label: "No target", tone: "neutral" },
};

const COLOR_SWATCHES = [
  "#15803d",
  "#2563eb",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#475569",
];

export default function BudgetPage() {
  const {
    activeWorkspace,
    isDemo,
    userId,
    accounts,
    categoryGroups,
    categories,
    allocations,
    targets,
    templates,
    transactions,
    activeMonthKey,
    setActiveMonthKey,
    fmt,
    refreshData,
    canWrite,
    preferences,
  } = useMoney();

  // Plan reset / temporary allocation simulation state
  const [simMode, setSimMode] = useState(false);
  const [simAllocations, setSimAllocations] = useState<Record<string, number>>({});

  // Modals
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveFrom, setMoveFrom] = useState("");
  const [moveTo, setMoveTo] = useState("");
  const [moveAmount, setMoveAmount] = useState("");

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");
  const [catGroupId, setCatGroupId] = useState("");
  const [catColor, setCatColor] = useState("#15803d");
  const [catCarryForward, setCatCarryForward] = useState(true);

  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const [targetModalCat, setTargetModalCat] = useState<Category | null>(null);
  const [targetType, setTargetType] = useState<TargetType>("monthly_spending");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [cadenceDays, setCadenceDays] = useState("30");
  const [targetPaused, setTargetPaused] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState("");

  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [saving, setSaving] = useState(false);

  const effectiveAllocations = useMemo(() => {
    if (!simMode) return allocations;
    const baseMap = new Map<string, typeof allocations[0]>();
    for (const al of allocations) {
      baseMap.set(`${al.month_key}:${al.category_id}`, { ...al });
    }
    for (const [catId, val] of Object.entries(simAllocations)) {
      const k = `${activeMonthKey}:${catId}`;
      const existing = baseMap.get(k);
      if (existing) {
        existing.assigned_amount = val;
      } else {
        baseMap.set(k, {
          id: `sim_${catId}`,
          workspace_id: activeWorkspace.id,
          month_key: activeMonthKey,
          category_id: catId,
          assigned_amount: val,
          notes: "",
          is_demo: isDemo,
        });
      }
    }
    return Array.from(baseMap.values());
  }, [simMode, simAllocations, allocations, activeMonthKey, activeWorkspace.id, isDemo]);

  const snapshot = useMemo(
    () =>
      computeBudgetMonthSnapshot({
        monthKey: activeMonthKey,
        accounts,
        categoryGroups,
        categories,
        allocations: effectiveAllocations,
        targets,
        transactions,
        currency: preferences.currency || "INR",
      }),
    [
      activeMonthKey,
      accounts,
      categoryGroups,
      categories,
      effectiveAllocations,
      targets,
      transactions,
      preferences.currency,
    ]
  );

  async function saveAssignedAmount(categoryId: string, rawVal: string) {
    const val = Math.max(0, Math.round((parseFloat(rawVal) || 0) * 100) / 100);
    if (simMode) {
      setSimAllocations((prev) => ({ ...prev, [categoryId]: val }));
      return;
    }
    if (!canWrite) return;

    const supabase = createClient();
    const { error } = await supabase.from("budget_allocations").upsert(
      {
        workspace_id: activeWorkspace.id,
        month_key: activeMonthKey,
        category_id: categoryId,
        assigned_amount: val,
        is_demo: isDemo,
      },
      { onConflict: "workspace_id,month_key,category_id" }
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    refreshData();
  }

  async function handleMoveMoney(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(moveAmount);
    if (Number.isNaN(amt) || amt <= 0 || !moveFrom || !moveTo || moveFrom === moveTo) {
      toast.error("Select two different categories and a positive amount.");
      return;
    }
    if (simMode) {
      const fromRow = snapshot.categoryMap[moveFrom];
      const toRow = snapshot.categoryMap[moveTo];
      setSimAllocations((prev) => ({
        ...prev,
        [moveFrom]: Math.max(0, (fromRow?.assigned ?? 0) - amt),
        [moveTo]: (toRow?.assigned ?? 0) + amt,
      }));
      setMoveOpen(false);
      toast.success("Moved in simulation preview");
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("move_budget_money", {
      p_workspace_id: activeWorkspace.id,
      p_month_key: activeMonthKey,
      p_from_category_id: moveFrom,
      p_to_category_id: moveTo,
      p_amount: amt,
      p_is_demo: isDemo,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Moved ${fmt(amt)} cleanly`);
    setMoveOpen(false);
    refreshData();
  }

  async function handleDuplicatePrevMonth() {
    if (!canWrite) return;
    const prevKey = addMonthsToKey(activeMonthKey, -1);
    const prevRows = allocations.filter((a) => a.month_key === prevKey && a.assigned_amount > 0);
    if (prevRows.length === 0) {
      toast.info(`No budget allocations found in ${formatMonthLabel(prevKey)}.`);
      return;
    }
    const supabase = createClient();
    const payload = prevRows.map((r) => ({
      workspace_id: activeWorkspace.id,
      month_key: activeMonthKey,
      category_id: r.category_id,
      assigned_amount: r.assigned_amount,
      is_demo: isDemo,
    }));
    const { error } = await supabase
      .from("budget_allocations")
      .upsert(payload, { onConflict: "workspace_id,month_key,category_id" });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Copied ${prevRows.length} allocations from ${formatMonthLabel(prevKey)}`);
    refreshData();
  }

  async function handleAutoAssignUnderfunded() {
    if (!canWrite) return;
    let remaining = snapshot.readyToAssign;
    if (remaining <= 0) {
      toast.info("Ready to Assign is ₹0 — add income or move money between categories.");
      return;
    }
    const updates: Array<{
      workspace_id: string;
      month_key: string;
      category_id: string;
      assigned_amount: number;
      is_demo: boolean;
    }> = [];

    for (const grp of snapshot.groups) {
      for (const row of grp.rows) {
        if (remaining <= 0) break;
        const needed = row.status === "overspent"
          ? Math.abs(row.available)
          : row.targetShortfall;
        if (needed > 0) {
          const add = Math.min(remaining, needed);
          updates.push({
            workspace_id: activeWorkspace.id,
            month_key: activeMonthKey,
            category_id: row.category.id,
            assigned_amount: Math.round((row.assigned + add) * 100) / 100,
            is_demo: isDemo,
          });
          remaining -= add;
        }
      }
    }

    if (updates.length === 0) {
      toast.info("All targets are already funded!");
      return;
    }

    const supabase = createClient();
    const { error } = await supabase
      .from("budget_allocations")
      .upsert(updates, { onConflict: "workspace_id,month_key,category_id" });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Auto-assigned across ${updates.length} categories`);
    refreshData();
  }

  async function applySimulation() {
    if (!canWrite) return;
    const entries = Object.entries(simAllocations);
    if (entries.length === 0) {
      setSimMode(false);
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const payload = entries.map(([catId, amount]) => ({
      workspace_id: activeWorkspace.id,
      month_key: activeMonthKey,
      category_id: catId,
      assigned_amount: amount,
      is_demo: isDemo,
    }));
    const { error } = await supabase
      .from("budget_allocations")
      .upsert(payload, { onConflict: "workspace_id,month_key,category_id" });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setSimMode(false);
    setSimAllocations({});
    toast.success("Simulated budget applied");
    refreshData();
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim() || !catGroupId) return;
    setSaving(true);
    const supabase = createClient();
    if (editingCat) {
      const { error } = await supabase
        .from("categories")
        .update({
          name: catName.trim(),
          group_id: catGroupId,
          color: catColor,
          carry_forward: catCarryForward,
        })
        .eq("id", editingCat.id);
      setSaving(false);
      if (error) return toast.error(error.message);
      toast.success("Category updated");
    } else {
      const { error } = await supabase.from("categories").insert({
        workspace_id: activeWorkspace.id,
        group_id: catGroupId,
        name: catName.trim(),
        color: catColor,
        carry_forward: catCarryForward,
        sort_order: categories.length + 1,
        is_demo: isDemo,
      });
      setSaving(false);
      if (error) return toast.error(error.message);
      toast.success("Category created");
    }
    setCatModalOpen(false);
    refreshData();
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("category_groups").insert({
      workspace_id: activeWorkspace.id,
      name: newGroupName.trim(),
      sort_order: categoryGroups.length + 1,
      is_demo: isDemo,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Category group added");
    setNewGroupName("");
    setGroupModalOpen(false);
    refreshData();
  }

  async function reorderCategory(cat: Category, dir: -1 | 1, siblings: Category[]) {
    const idx = siblings.findIndex((c) => c.id === cat.id);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;
    const other = siblings[swapIdx];
    const supabase = createClient();
    await Promise.all([
      supabase.from("categories").update({ sort_order: other.sort_order }).eq("id", cat.id),
      supabase.from("categories").update({ sort_order: cat.sort_order }).eq("id", other.id),
    ]);
    refreshData();
  }

  function openTargetModal(cat: Category, existing: BudgetTarget | null) {
    setTargetModalCat(cat);
    setTargetType(existing?.target_type ?? "monthly_spending");
    setTargetAmount(existing ? String(existing.target_amount) : "");
    setTargetDate(existing?.target_date ?? "");
    setCadenceDays(existing?.cadence_days ? String(existing.cadence_days) : "30");
    setTargetPaused(existing?.is_paused ?? false);
    setSnoozedUntil(existing?.snoozed_until ?? "");
  }

  async function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    if (!targetModalCat) return;
    const amt = parseFloat(targetAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      toast.error("Enter a valid positive target amount.");
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("budget_targets").upsert(
      {
        workspace_id: activeWorkspace.id,
        category_id: targetModalCat.id,
        target_type: targetType,
        target_amount: amt,
        target_date: targetType === "fixed_by_date" ? targetDate || null : null,
        cadence_days: targetType === "custom_recurring" ? parseInt(cadenceDays, 10) || 30 : null,
        is_paused: targetPaused,
        snoozed_until: snoozedUntil || null,
        is_demo: isDemo,
      },
      { onConflict: "category_id" }
    );
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Budget target saved");
    setTargetModalCat(null);
    refreshData();
  }

  async function handleDeleteTarget() {
    if (!targetModalCat) return;
    const supabase = createClient();
    await supabase.from("budget_targets").delete().eq("category_id", targetModalCat.id);
    toast.success("Target removed");
    setTargetModalCat(null);
    refreshData();
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!templateName.trim()) return;
    const items = Object.values(snapshot.categoryMap)
      .filter((r) => r.assigned > 0)
      .map((r) => ({ category_id: r.category.id, assigned_amount: r.assigned }));
    const supabase = createClient();
    const { error } = await supabase.from("budget_templates").insert({
      workspace_id: activeWorkspace.id,
      name: templateName.trim(),
      allocations: items,
      is_demo: isDemo,
      created_by: userId,
    });
    if (error) return toast.error(error.message);
    toast.success("Budget template saved");
    setTemplateName("");
    setTemplateModalOpen(false);
    refreshData();
  }

  async function applyTemplate(tplId: string) {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl || !tpl.allocations?.length) return;
    const supabase = createClient();
    const rows = tpl.allocations.map((a) => ({
      workspace_id: activeWorkspace.id,
      month_key: activeMonthKey,
      category_id: a.category_id,
      assigned_amount: a.assigned_amount,
      is_demo: isDemo,
    }));
    const { error } = await supabase
      .from("budget_allocations")
      .upsert(rows, { onConflict: "workspace_id,month_key,category_id" });
    if (error) return toast.error(error.message);
    toast.success(`Applied template "${tpl.name}"`);
    refreshData();
  }

  return (
    <div className="space-y-6">
      {/* Header & Month Navigator */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Budget</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Zero-based budgeting · Give every available rupee a purposeful job before spending.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            <button
              type="button"
              onClick={() => setActiveMonthKey(addMonthsToKey(activeMonthKey, -1))}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-medium min-w-[100px] text-center">
              {formatMonthLabel(activeMonthKey)}
            </span>
            <button
              type="button"
              onClick={() => setActiveMonthKey(addMonthsToKey(activeMonthKey, 1))}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {canWrite && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setMoveOpen(true)}>
                <ArrowRightLeft className="h-3.5 w-3.5" /> Move money
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void handleDuplicatePrevMonth()}>
                <Copy className="h-3.5 w-3.5" /> Duplicate prev month
              </Button>
              <Button
                size="sm"
                variant={simMode ? "positive" : "secondary"}
                onClick={() => {
                  if (simMode) {
                    setSimMode(false);
                    setSimAllocations({});
                  } else {
                    setSimMode(true);
                    toast.info("Plan Reset Simulator active — test allocations safely.");
                  }
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {simMode ? "Exit simulator" : "Plan reset simulator"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Simulation Banner */}
      {simMode && (
        <Card className="border-[var(--accent-positive)] bg-[var(--accent-positive-soft)]">
          <CardContent className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              <strong>Plan Reset Simulator active:</strong> Adjust any category amounts below without modifying saved records until you confirm.
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSimMode(false);
                  setSimAllocations({});
                }}
              >
                Discard
              </Button>
              <Button size="sm" variant="positive" disabled={saving} onClick={() => void applySimulation()}>
                Apply simulated budget
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Ready to Assign + Month Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card
          className={
            snapshot.readyToAssign < 0
              ? "border-[var(--accent-negative)]"
              : snapshot.readyToAssign === 0
                ? "border-[var(--accent-positive)]"
                : ""
          }
        >
          <CardHeader className="pb-1">
            <CardDescription>Ready to Assign</CardDescription>
            <CardTitle
              className={`text-2xl money-num ${
                snapshot.readyToAssign < 0
                  ? "text-[var(--accent-negative)]"
                  : snapshot.readyToAssign === 0
                    ? "text-[var(--accent-positive)]"
                    : "text-[var(--text-primary)]"
              }`}
            >
              {fmt(snapshot.readyToAssign)}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>
              {snapshot.readyToAssign === 0
                ? "Every rupee has a job"
                : snapshot.readyToAssign > 0
                  ? "Assign to categories below"
                  : "Over-assigned — trim categories"}
            </span>
            {canWrite && snapshot.readyToAssign > 0 && (
              <button
                type="button"
                onClick={() => void handleAutoAssignUnderfunded()}
                className="text-[var(--accent-positive)] font-medium hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <Sparkles className="h-3 w-3" /> Auto-fill
              </button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Assigned This Month</CardDescription>
            <CardTitle className="text-2xl money-num">{fmt(snapshot.totalAssignedThisMonth)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Inflows this month: {fmt(snapshot.totalInflowsThisMonth)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Activity (Spent / Refunds)</CardDescription>
            <CardTitle className="text-2xl money-num">{fmt(snapshot.totalActivityThisMonth)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Available across categories: {fmt(snapshot.totalAvailableAcrossCategories)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Budget Alerts</CardDescription>
            <CardTitle className="text-2xl money-num">
              {snapshot.overspentTotal > 0
                ? fmt(snapshot.overspentTotal)
                : fmt(snapshot.underfundedTotal)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            {snapshot.overspentTotal > 0
              ? "Overspent — cover from another category"
              : snapshot.underfundedTotal > 0
                ? "Underfunded target shortfall"
                : "All categories healthy"}
          </CardContent>
        </Card>
      </div>

      {/* Category & Template Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingCat(null);
                  setCatName("");
                  setCatGroupId(categoryGroups[0]?.id ?? "");
                  setCatColor("#15803d");
                  setCatCarryForward(true);
                  setCatModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> New category
              </Button>
              <Button size="sm" variant="outline" onClick={() => setGroupModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> New group
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setTemplateModalOpen(true)}>
                <Bookmark className="h-3.5 w-3.5" /> Save template
              </Button>
            </>
          )}
        </div>

        {templates.length > 0 && canWrite && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-muted)]">Apply template:</span>
            <Select
              className="h-8 w-44 text-xs"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) void applyTemplate(e.target.value);
                e.target.value = "";
              }}
            >
              <option value="">Choose template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {/* Category Groups Table */}
      <div className="space-y-4">
        {snapshot.groups.map((grp) => (
          <Card key={grp.group.id} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-subtle)] px-5 py-3 border-b border-[var(--border-subtle)]">
              <span className="text-sm font-semibold">{grp.group.name}</span>
              <div className="flex items-center gap-6 text-xs money-num text-[var(--text-secondary)]">
                <span>Assigned: {fmt(grp.totalAssigned)}</span>
                <span>Activity: {fmt(grp.totalActivity)}</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  Available: {fmt(grp.totalAvailable)}
                </span>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {grp.rows.map((row) => {
                const badge = STATUS_BADGE[row.status];
                const siblings = grp.rows.map((r) => r.category);
                return (
                  <div
                    key={row.category.id}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center px-5 py-3 hover:bg-[var(--bg-subtle)]/40 transition-colors"
                  >
                    <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: row.category.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium truncate">
                            {row.category.name}
                          </span>
                          <Badge tone={badge.tone} className="text-[10px] py-0">
                            {badge.label}
                          </Badge>
                        </div>
                        {row.targetExplanation && (
                          <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {row.targetExplanation}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-2">
                      <span className="lg:hidden text-xs text-[var(--text-muted)]">Assigned</span>
                      <Input
                        type="number"
                        step="1"
                        min="0"
                        disabled={!canWrite}
                        defaultValue={row.assigned}
                        key={`${activeMonthKey}-${row.category.id}-${row.assigned}`}
                        onBlur={(e) => {
                          const v = parseFloat(e.target.value) || 0;
                          if (v !== row.assigned) {
                            void saveAssignedAmount(row.category.id, e.target.value);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        className="h-8 w-28 text-right money-num text-sm"
                      />
                    </div>

                    <div className="lg:col-span-2 flex items-center justify-between lg:justify-end text-sm money-num text-[var(--text-secondary)]">
                      <span className="lg:hidden text-xs text-[var(--text-muted)]">Activity</span>
                      <span>{fmt(row.activity)}</span>
                    </div>

                    <div className="lg:col-span-2 flex items-center justify-between lg:justify-end">
                      <span className="lg:hidden text-xs text-[var(--text-muted)]">Available</span>
                      <span
                        className={`text-sm font-semibold money-num px-2.5 py-0.5 rounded-full ${
                          row.available < 0
                            ? "bg-[var(--accent-negative-soft)] text-[var(--accent-negative)]"
                            : row.available > 0
                              ? "bg-[var(--accent-positive-soft)] text-[var(--accent-positive)]"
                              : "text-[var(--text-muted)]"
                        }`}
                      >
                        {fmt(row.available)}
                      </span>
                    </div>

                    <div className="lg:col-span-2 flex items-center justify-end gap-1">
                      {canWrite && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Configure target"
                            onClick={() => openTargetModal(row.category, row.target)}
                          >
                            <Target className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Edit category"
                            onClick={() => {
                              setEditingCat(row.category);
                              setCatName(row.category.name);
                              setCatGroupId(row.category.group_id);
                              setCatColor(row.category.color);
                              setCatCarryForward(row.category.carry_forward);
                              setCatModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <button
                            type="button"
                            onClick={() => void reorderCategory(row.category, -1, siblings)}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            aria-label="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void reorderCategory(row.category, 1, siblings)}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            aria-label="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>

      {/* Move Money Modal */}
      <Modal
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title="Move money between categories"
        description="Cover overspending or reprioritize funds cleanly."
      >
        <form onSubmit={handleMoveMoney} className="space-y-4">
          <div>
            <Label>From category</Label>
            <Select value={moveFrom} onChange={(e) => setMoveFrom(e.target.value)} required>
              <option value="">Select source...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Assigned: {fmt(snapshot.categoryMap[c.id]?.assigned ?? 0)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>To category</Label>
            <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} required>
              <option value="">Select destination...</option>
              {categories
                .filter((c) => c.id !== moveFrom)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Available: {fmt(snapshot.categoryMap[c.id]?.available ?? 0)})
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Amount</Label>
            <Input
              type="number"
              step="0.01"
              min="1"
              value={moveAmount}
              onChange={(e) => setMoveAmount(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMoveOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Moving..." : "Move money"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? "Edit category" : "Create category"}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <Label>Category name</Label>
            <Input
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Organic Groceries"
              required
            />
          </div>
          <div>
            <Label>Group</Label>
            <Select value={catGroupId} onChange={(e) => setCatGroupId(e.target.value)} required>
              {categoryGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Color tag</Label>
            <div className="flex gap-2">
              {COLOR_SWATCHES.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setCatColor(col)}
                  className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                    catColor === col ? "border-[var(--text-primary)] scale-110" : "border-transparent"
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={catCarryForward}
              onChange={(e) => setCatCarryForward(e.target.checked)}
            />
            <span>Carry forward unspent positive balance to next month</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCatModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save category"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* New Group Modal */}
      <Modal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title="New category group"
      >
        <form onSubmit={handleCreateGroup} className="space-y-4">
          <div>
            <Label>Group name</Label>
            <Input
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="e.g. Parents & Family Support"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setGroupModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Create group
            </Button>
          </div>
        </form>
      </Modal>

      {/* Target Editor Modal */}
      <Modal
        open={Boolean(targetModalCat)}
        onClose={() => setTargetModalCat(null)}
        title={`Smart target · ${targetModalCat?.name ?? ""}`}
        description="Money automatically calculates monthly recommendations and status."
      >
        <form onSubmit={handleSaveTarget} className="space-y-4">
          <div>
            <Label>Target type</Label>
            <Select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as TargetType)}
            >
              <option value="monthly_spending">Monthly spending target</option>
              <option value="monthly_savings">Monthly savings target</option>
              <option value="annual_savings">Annual savings target</option>
              <option value="fixed_by_date">Fixed amount by target date</option>
              <option value="weekly_spending">Weekly spending limit</option>
              <option value="custom_recurring">Custom recurring target</option>
              <option value="emergency_fund">Emergency fund target</option>
            </Select>
          </div>
          <div>
            <Label>Target amount</Label>
            <Input
              type="number"
              step="1"
              min="1"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              required
            />
          </div>
          {targetType === "fixed_by_date" && (
            <div>
              <Label>Target date</Label>
              <Input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                required
              />
            </div>
          )}
          {targetType === "custom_recurring" && (
            <div>
              <Label>Repeat every (days)</Label>
              <Input
                type="number"
                min="1"
                value={cadenceDays}
                onChange={(e) => setCadenceDays(e.target.value)}
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={targetPaused}
                onChange={(e) => setTargetPaused(e.target.checked)}
              />
              <span>Pause target</span>
            </label>
            <div>
              <Label>Snooze until date (optional)</Label>
              <Input
                type="date"
                value={snoozedUntil}
                onChange={(e) => setSnoozedUntil(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-between pt-2">
            <Button type="button" variant="ghost" onClick={() => void handleDeleteTarget()}>
              Remove target
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setTargetModalCat(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                Save target
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Save Template Modal */}
      <Modal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        title="Save month as budget template"
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div>
            <Label>Template name</Label>
            <Input
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="e.g. Standard Salary Month"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setTemplateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save template</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
