"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { SavingsGoal } from "@/lib/finance/types";
import { toast } from "sonner";
import { Plus, Target, Flame, Pause, Play, Coins, Trophy } from "lucide-react";

export default function GoalsPage() {
  const {
    goals,
    challenges,
    categories,
    activeWorkspace,
    isDemo,
    fmt,
    fmtDate,
    refreshData,
    canWrite,
  } = useMoney();

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [targetDate, setTargetDate] = useState("");
  const [priority, setPriority] = useState<"high" | "medium" | "low">("medium");
  const [monthlyContribution, setMonthlyContribution] = useState("5000");
  const [categoryId, setCategoryId] = useState("");
  const [color, setColor] = useState("#15803d");

  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribAmount, setContribAmount] = useState("");
  const [contribNote, setContribNote] = useState("");

  const [chalModalOpen, setChalModalOpen] = useState(false);
  const [chalTitle, setChalTitle] = useState("");
  const [chalType, setChalType] = useState("no_shopping_week");
  const [chalDays, setChalDays] = useState("7");
  const [chalAmount, setChalAmount] = useState("2000");
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => {
    const active = goals.filter((g) => g.status !== "archived");
    const targetSum = active.reduce((s, g) => s + g.target_amount, 0);
    const savedSum = active.reduce((s, g) => s + g.current_amount, 0);
    return { activeCount: active.length, targetSum, savedSum };
  }, [goals]);

  function openNew() {
    setEditingGoal(null);
    setName("");
    setTargetAmount("");
    setCurrentAmount("0");
    setTargetDate("");
    setPriority("medium");
    setMonthlyContribution("5000");
    setCategoryId("");
    setColor("#15803d");
    setGoalModalOpen(true);
  }

  function openEdit(g: SavingsGoal) {
    setEditingGoal(g);
    setName(g.name);
    setTargetAmount(String(g.target_amount));
    setCurrentAmount(String(g.current_amount));
    setTargetDate(g.target_date ?? "");
    setPriority(g.priority);
    setMonthlyContribution(String(g.monthly_contribution));
    setCategoryId(g.category_id ?? "");
    setColor(g.color);
    setGoalModalOpen(true);
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    const tgt = parseFloat(targetAmount);
    const cur = parseFloat(currentAmount) || 0;
    if (Number.isNaN(tgt) || tgt <= 0) return toast.error("Enter a valid target amount.");
    setSaving(true);
    const supabase = createClient();
    const payload = {
      workspace_id: activeWorkspace.id,
      name: name.trim(),
      category_id: categoryId || null,
      target_amount: tgt,
      current_amount: cur,
      target_date: targetDate || null,
      priority,
      monthly_contribution: parseFloat(monthlyContribution) || 0,
      color,
      status: cur >= tgt ? "completed" : editingGoal?.status ?? "active",
      is_demo: isDemo,
    };

    const { error } = editingGoal
      ? await supabase.from("savings_goals").update(payload).eq("id", editingGoal.id)
      : await supabase.from("savings_goals").insert(payload);

    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editingGoal ? "Goal updated" : "Goal created");
    setGoalModalOpen(false);
    refreshData();
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    if (!contribGoal) return;
    const amt = parseFloat(contribAmount);
    if (Number.isNaN(amt) || amt <= 0) return toast.error("Enter a positive amount.");
    setSaving(true);
    const supabase = createClient();
    const nextTotal = contribGoal.current_amount + amt;
    const reachedGoal = nextTotal >= contribGoal.target_amount;

    const { error: logErr } = await supabase.from("goal_contributions").insert({
      workspace_id: activeWorkspace.id,
      goal_id: contribGoal.id,
      amount: amt,
      note: contribNote.trim() || "Manual contribution",
      is_demo: isDemo,
    });
    if (logErr) {
      setSaving(false);
      return toast.error(logErr.message);
    }

    const { error } = await supabase
      .from("savings_goals")
      .update({
        current_amount: nextTotal,
        status: reachedGoal ? "completed" : contribGoal.status,
      })
      .eq("id", contribGoal.id);
    setSaving(false);
    if (error) return toast.error(error.message);

    toast.success(
      reachedGoal
        ? `Milestone reached! "${contribGoal.name}" is 100% funded.`
        : `Added ${fmt(amt)} to ${contribGoal.name}`
    );
    setContribGoal(null);
    setContribAmount("");
    setContribNote("");
    refreshData();
  }

  async function togglePause(g: SavingsGoal) {
    const next = g.status === "paused" ? "active" : "paused";
    const supabase = createClient();
    const { error } = await supabase.from("savings_goals").update({ status: next }).eq("id", g.id);
    if (error) return toast.error(error.message);
    toast.success(next === "paused" ? "Goal paused" : "Goal resumed");
    refreshData();
  }

  async function handleCreateChallenge(e: React.FormEvent) {
    e.preventDefault();
    if (!chalTitle.trim()) return;
    const days = Math.max(1, parseInt(chalDays, 10) || 7);
    const start = new Date();
    const end = new Date(start);
    end.setDate(start.getDate() + days);

    const supabase = createClient();
    const { error } = await supabase.from("financial_challenges").insert({
      workspace_id: activeWorkspace.id,
      title: chalTitle.trim(),
      challenge_type: chalType,
      target_days: days,
      progress_days: 0,
      target_amount: parseFloat(chalAmount) || null,
      start_date: start.toISOString().slice(0, 10),
      end_date: end.toISOString().slice(0, 10),
      status: "active",
      is_demo: isDemo,
    });
    if (error) return toast.error(error.message);
    toast.success("Challenge started");
    setChalModalOpen(false);
    setChalTitle("");
    refreshData();
  }

  async function incrementChallenge(id: string, currentDays: number, targetDays: number) {
    const next = Math.min(targetDays, currentDays + 1);
    const supabase = createClient();
    await supabase
      .from("financial_challenges")
      .update({
        progress_days: next,
        status: next >= targetDays ? "completed" : "active",
      })
      .eq("id", id);
    toast.success(next >= targetDays ? "Challenge completed!" : "Day logged!");
    refreshData();
  }

  function computeRecommendation(g: SavingsGoal): string {
    const remaining = Math.max(0, g.target_amount - g.current_amount);
    if (remaining === 0) return "Goal reached!";
    if (g.target_date) {
      const now = new Date();
      const tgt = new Date(`${g.target_date}T00:00:00`);
      const months = Math.max(
        1,
        (tgt.getFullYear() - now.getFullYear()) * 12 + (tgt.getMonth() - now.getMonth())
      );
      const needed = Math.ceil(remaining / months);
      return `Save ${fmt(needed)}/month to reach your ${fmt(g.target_amount)} goal in ${months} month${months === 1 ? "" : "s"}.`;
    }
    if (g.monthly_contribution > 0) {
      const months = Math.ceil(remaining / g.monthly_contribution);
      return `At ${fmt(g.monthly_contribution)}/month, you'll complete this in ~${months} month${months === 1 ? "" : "s"}.`;
    }
    return `${fmt(remaining)} remaining to reach your target.`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Goals &amp; Challenges</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Save purposefully for emergencies, travel, upgrades, and life milestones.
          </p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setChalModalOpen(true)}>
              <Flame className="h-3.5 w-3.5" /> New challenge
            </Button>
            <Button size="sm" onClick={openNew}>
              <Plus className="h-4 w-4" /> New goal
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Active Goals</CardDescription>
            <CardTitle className="text-xl money-num">{summary.activeCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Total Saved Toward Goals</CardDescription>
            <CardTitle className="text-xl money-num text-[var(--accent-positive)]">
              {fmt(summary.savedSum)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Combined Goal Targets</CardDescription>
            <CardTitle className="text-xl money-num">{fmt(summary.targetSum)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {goals.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <Target className="h-8 w-8 mx-auto text-[var(--text-muted)]" />
            <div className="text-sm font-medium">No savings goals yet</div>
            <p className="text-xs text-[var(--text-muted)]">
              Start with an Emergency Fund, Laptop, or Trip goal and link it to a budget category.
            </p>
            {canWrite && (
              <Button onClick={openNew}>
                <Plus className="h-4 w-4" /> Create your first goal
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const pct = Math.min(100, Math.round((g.current_amount / g.target_amount) * 100));
            return (
              <Card key={g.id} className={g.status === "paused" ? "opacity-75" : ""}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: g.color }}
                        />
                        {g.name}
                        {pct >= 100 && <Trophy className="h-4 w-4 text-[var(--accent-positive)]" />}
                      </CardTitle>
                      <CardDescription>
                        Priority: {g.priority}
                        {g.target_date ? ` · Due ${fmtDate(g.target_date)}` : ""}
                      </CardDescription>
                    </div>
                    <Badge
                      tone={
                        g.status === "completed"
                          ? "positive"
                          : g.status === "paused"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {g.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-semibold money-num">{fmt(g.current_amount)}</span>
                    <span className="text-xs text-[var(--text-muted)] money-num">
                      of {fmt(g.target_amount)} ({pct}%)
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: g.color }}
                    />
                  </div>

                  <p className="text-xs text-[var(--text-secondary)]">
                    {computeRecommendation(g)}
                  </p>

                  {canWrite && (
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setContribGoal(g);
                          setContribAmount(String(g.monthly_contribution || 1000));
                        }}
                      >
                        <Coins className="h-3.5 w-3.5" /> Add contribution
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => openEdit(g)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void togglePause(g)}>
                        {g.status === "paused" ? (
                          <Play className="h-3.5 w-3.5" />
                        ) : (
                          <Pause className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Financial Challenges */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-[var(--accent-warning)]" />
            Financial Challenges
          </CardTitle>
          <CardDescription>
            Build intentional spending habits with short, motivating streaks
          </CardDescription>
        </CardHeader>
        <CardContent>
          {challenges.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4">
              No active challenges. Try a No-Spend Day or No Food Delivery Week!
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {challenges.map((ch) => {
                const pct = Math.min(100, Math.round((ch.progress_days / ch.target_days) * 100));
                return (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-[var(--border-subtle)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{ch.title}</span>
                      <Badge tone={ch.status === "completed" ? "positive" : "neutral"}>
                        {ch.progress_days}/{ch.target_days} days
                      </Badge>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent-positive)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {canWrite && ch.status === "active" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void incrementChallenge(ch.id, ch.progress_days, ch.target_days)}
                      >
                        Check in today (+1 day)
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Goal Modal */}
      <Modal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? "Edit savings goal" : "Create savings goal"}
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <div>
            <Label>Goal name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. MacBook Air, Emergency Fund, Europe Trip"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Target amount</Label>
              <Input
                type="number"
                step="1"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Current saved</Label>
              <Input
                type="number"
                step="1"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Target date (optional)</Label>
              <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </div>
            <div>
              <Label>Planned monthly contribution</Label>
              <Input
                type="number"
                value={monthlyContribution}
                onChange={(e) => setMonthlyContribution(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Priority</Label>
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value as "high" | "medium" | "low")}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>
            <div>
              <Label>Link budget category (optional)</Label>
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setGoalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save goal"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Contribution Modal */}
      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={`Add to ${contribGoal?.name ?? ""}`}
      >
        <form onSubmit={handleContribute} className="space-y-4">
          <div>
            <Label>Contribution amount</Label>
            <Input
              type="number"
              step="0.01"
              min="1"
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              required
            />
          </div>
          <div>
            <Label>Note</Label>
            <Input
              value={contribNote}
              onChange={(e) => setContribNote(e.target.value)}
              placeholder="e.g. Monthly SIP transfer"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setContribGoal(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="positive" disabled={saving}>
              Record contribution
            </Button>
          </div>
        </form>
      </Modal>

      {/* Challenge Modal */}
      <Modal
        open={chalModalOpen}
        onClose={() => setChalModalOpen(false)}
        title="Start a financial challenge"
      >
        <form onSubmit={handleCreateChallenge} className="space-y-4">
          <div>
            <Label>Challenge title</Label>
            <Input
              value={chalTitle}
              onChange={(e) => setChalTitle(e.target.value)}
              placeholder="e.g. 7 Days No Food Delivery"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Type</Label>
              <Select value={chalType} onChange={(e) => setChalType(e.target.value)}>
                <option value="no_spend_day">No-spend day</option>
                <option value="no_shopping_week">No unnecessary shopping week</option>
                <option value="save_target">Save target this month</option>
                <option value="reduce_category">Reduce food delivery</option>
                <option value="emergency_fund">Build emergency fund</option>
              </Select>
            </div>
            <div>
              <Label>Duration (days)</Label>
              <Input type="number" min="1" value={chalDays} onChange={(e) => setChalDays(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Target savings (₹, optional)</Label>
            <Input type="number" value={chalAmount} onChange={(e) => setChalAmount(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setChalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Start challenge</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
