"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { PaymentMethod, Subscription } from "@/lib/finance/types";
import { toast } from "sonner";
import { Plus, Repeat, Bell, Pause, Play, Archive, CheckCircle2 } from "lucide-react";

function toMonthlyEquivalent(amount: number, freq: Subscription["frequency"]): number {
  if (freq === "weekly") return (amount * 52) / 12;
  if (freq === "quarterly") return amount / 3;
  if (freq === "yearly") return amount / 12;
  return amount;
}

function advanceDate(dateStr: string, freq: Subscription["frequency"]): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (freq === "weekly") d.setDate(d.getDate() + 7);
  else if (freq === "quarterly") d.setMonth(d.getMonth() + 3);
  else if (freq === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

export default function SubscriptionsPage() {
  const {
    subscriptions,
    reminders,
    accounts,
    categories,
    activeWorkspace,
    isDemo,
    fmt,
    fmtDate,
    refreshData,
    canWrite,
  } = useMoney();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<Subscription["frequency"]>("monthly");
  const [nextDueDate, setNextDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [saving, setSaving] = useState(false);

  const metrics = useMemo(() => {
    const active = subscriptions.filter((s) => s.status === "active");
    const monthly = active.reduce((s, sub) => s + toMonthlyEquivalent(sub.amount, sub.frequency), 0);
    return {
      activeCount: active.length,
      monthlyCost: Math.round(monthly * 100) / 100,
      annualCost: Math.round(monthly * 12 * 100) / 100,
    };
  }, [subscriptions]);

  function openNew() {
    setEditing(null);
    setName("");
    setAmount("");
    setFrequency("monthly");
    setNextDueDate(new Date().toISOString().slice(0, 10));
    setAccountId(accounts[0]?.id ?? "");
    setCategoryId("");
    setPaymentMethod("upi");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (Number.isNaN(amt) || amt <= 0) return toast.error("Enter a positive amount.");
    setSaving(true);
    const supabase = createClient();
    const payload = {
      workspace_id: activeWorkspace.id,
      name: name.trim(),
      amount: amt,
      frequency,
      next_due_date: nextDueDate,
      account_id: accountId || null,
      category_id: categoryId || null,
      payment_method: paymentMethod,
      is_demo: isDemo,
    };

    const { error } = editing
      ? await supabase.from("subscriptions").update(payload).eq("id", editing.id)
      : await supabase.from("subscriptions").insert(payload);

    if (!error && !editing) {
      await supabase.from("reminders").insert({
        workspace_id: activeWorkspace.id,
        title: `${name.trim()} Renewal`,
        reminder_type: "subscription",
        due_date: nextDueDate,
        amount: amt,
        is_demo: isDemo,
      });
    }

    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Subscription updated" : "Subscription & in-app reminder created");
    setModalOpen(false);
    refreshData();
  }

  async function updateStatus(sub: Subscription, status: Subscription["status"]) {
    const supabase = createClient();
    await supabase.from("subscriptions").update({ status }).eq("id", sub.id);
    toast.success(`Subscription ${status}`);
    refreshData();
  }

  async function markPaidAndAdvance(sub: Subscription) {
    if (!sub.account_id) {
      toast.error("Assign a payment account to this subscription first.");
      return;
    }
    const supabase = createClient();
    const { error } = await supabase.rpc("create_transaction_atomic", {
      p_workspace_id: activeWorkspace.id,
      p_type: "expense",
      p_amount: sub.amount,
      p_transaction_date: sub.next_due_date,
      p_description: `${sub.name} renewal`,
      p_merchant_name: sub.name,
      p_category_id: sub.category_id,
      p_account_id: sub.account_id,
      p_transfer_account_id: null,
      p_payment_method: sub.payment_method,
      p_notes: "Subscription renewal",
      p_is_cleared: true,
      p_is_recurring: true,
      p_import_hash: null,
      p_is_demo: isDemo,
    });
    if (error) return toast.error(error.message);

    await supabase
      .from("subscriptions")
      .update({ next_due_date: advanceDate(sub.next_due_date, sub.frequency) })
      .eq("id", sub.id);

    toast.success(`Recorded ${sub.name} payment & scheduled next renewal`);
    refreshData();
  }

  async function toggleReminderDone(id: string, done: boolean) {
    const supabase = createClient();
    await supabase.from("reminders").update({ is_completed: done }).eq("id", id);
    refreshData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Subscriptions &amp; Bills</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Track OTT, broadband, recharge, rent, gym, insurance &amp; recurring renewals with free in-app reminders.
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={openNew}>
            <Plus className="h-4 w-4" /> Add subscription
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Monthly Equivalent Cost</CardDescription>
            <CardTitle className="text-xl money-num">{fmt(metrics.monthlyCost)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Annual Subscription Cost</CardDescription>
            <CardTitle className="text-xl money-num">{fmt(metrics.annualCost)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Active Subscriptions</CardDescription>
            <CardTitle className="text-xl money-num">{metrics.activeCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Recurring Subscriptions</CardTitle>
            <CardDescription>Ordered by next due date</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {subscriptions.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Repeat className="h-7 w-7 mx-auto text-[var(--text-muted)]" />
                <p className="text-xs text-[var(--text-muted)]">
                  Add Netflix, JioFiber, Spotify, Rent, or Insurance to prevent surprise renewals.
                </p>
              </div>
            ) : (
              subscriptions.map((s) => (
                <div
                  key={s.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3.5 ${
                    s.status !== "active" ? "opacity-60" : ""
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{s.name}</span>
                      <Badge tone={s.status === "active" ? "positive" : "neutral"}>
                        {s.status}
                      </Badge>
                      <Badge tone="neutral">{s.frequency}</Badge>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      Next due: {fmtDate(s.next_due_date)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm money-num mr-2">{fmt(s.amount)}</span>
                    {canWrite && s.status === "active" && (
                      <Button size="sm" variant="secondary" onClick={() => void markPaidAndAdvance(s)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Pay &amp; advance
                      </Button>
                    )}
                    {canWrite && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void updateStatus(s, s.status === "paused" ? "active" : "paused")
                          }
                        >
                          {s.status === "paused" ? (
                            <Play className="h-3.5 w-3.5" />
                          ) : (
                            <Pause className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void updateStatus(s, "archived")}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--accent-warning)]" />
              In-App Reminders
            </CardTitle>
            <CardDescription>Zero paid SMS/email APIs needed</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {reminders.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No pending reminders.
              </p>
            ) : (
              reminders.map((r) => (
                <label
                  key={r.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-2.5 text-xs cursor-pointer ${
                    r.is_completed ? "opacity-50 line-through" : ""
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={r.is_completed}
                      onChange={(e) => void toggleReminderDone(r.id, e.target.checked)}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-medium">{r.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {fmtDate(r.due_date)}
                      </div>
                    </div>
                  </div>
                  {r.amount !== null && <span className="money-num font-medium">{fmt(r.amount)}</span>}
                </label>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add recurring subscription or bill"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Netflix, JioFiber, Gym"
                required
              />
            </div>
            <div>
              <Label>Amount</Label>
              <Input
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Frequency</Label>
              <Select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as Subscription["frequency"])}
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </div>
            <div>
              <Label>Next due date</Label>
              <Input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Payment account</Label>
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Optional</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Category</Label>
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Optional</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Save subscription
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
