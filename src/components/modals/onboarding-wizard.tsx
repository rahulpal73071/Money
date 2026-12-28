"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import type { AccountType } from "@/lib/finance/types";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, Sparkles, IndianRupee } from "lucide-react";

const INDIAN_TEMPLATE_GROUPS = [
  "Housing & Utilities",
  "Daily Living & Food",
  "Transport & Fuel",
  "Health & Education",
  "Lifestyle & Subscriptions",
  "Savings & Investments",
  "Debt & EMIs",
];

export function OnboardingWizard() {
  const {
    profile,
    preferences,
    activeWorkspace,
    userId,
    accounts,
    toggleDemoMode,
    refreshData,
  } = useMoney();

  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState(1);
  const [currency, setCurrency] = useState(preferences.currency || "INR");
  const [accountName, setAccountName] = useState("Primary Bank Account");
  const [accountType, setAccountType] = useState<AccountType>("savings");
  const [institution, setInstitution] = useState("HDFC Bank");
  const [openingBalance, setOpeningBalance] = useState("50000");
  const [salaryFreq, setSalaryFreq] = useState(preferences.salary_frequency || "monthly");
  const [monthlyIncome, setMonthlyIncome] = useState(
    String(preferences.monthly_income_estimate || 60000)
  );
  const [selectedGroups, setSelectedGroups] = useState<string[]>(INDIAN_TEMPLATE_GROUPS);
  const [goalName, setGoalName] = useState("Emergency Fund");
  const [goalAmount, setGoalAmount] = useState("200000");
  const [goalMonthly, setGoalMonthly] = useState("10000");
  const [saving, setSaving] = useState(false);

  // Only show wizard for fresh live accounts without completed onboarding
  const open = !profile.onboarding_completed && !profile.is_demo_enabled && !dismissed && accounts.length === 0;

  if (!open) return null;

  const toggleGroup = (g: string) => {
    setSelectedGroups((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]
    );
  };

  async function handleFinish(skipExtras = false) {
    setSaving(true);
    const supabase = createClient();
    try {
      await supabase
        .from("user_preferences")
        .update({
          currency,
          salary_frequency: salaryFreq,
          monthly_income_estimate: parseFloat(monthlyIncome) || 0,
        })
        .eq("user_id", userId);

      if (!skipExtras && accountName.trim()) {
        const bal = parseFloat(openingBalance) || 0;
        const { data: acc } = await supabase
          .from("accounts")
          .insert({
            workspace_id: activeWorkspace.id,
            user_id: userId,
            name: accountName.trim(),
            type: accountType,
            institution: institution.trim(),
            currency,
            opening_balance: bal,
            current_balance: bal,
            is_budget_account: !["investment", "loan", "other_asset"].includes(accountType),
            is_demo: false,
          })
          .select("id")
          .single();

        if (acc) {
          await supabase.from("account_balance_history").insert({
            workspace_id: activeWorkspace.id,
            account_id: acc.id,
            balance: bal,
            source: "opening",
            note: "Initial onboarding balance",
            created_by: userId,
          });
        }
      }

      if (!skipExtras && selectedGroups.length > 0 && selectedGroups.length < INDIAN_TEMPLATE_GROUPS.length) {
        // Hide unselected groups cleanly
        const unselected = INDIAN_TEMPLATE_GROUPS.filter((g) => !selectedGroups.includes(g));
        if (unselected.length > 0) {
          await supabase
            .from("category_groups")
            .update({ is_hidden: true })
            .eq("workspace_id", activeWorkspace.id)
            .in("name", unselected);
        }
      }

      if (!skipExtras && goalName.trim() && parseFloat(goalAmount) > 0) {
        await supabase.from("savings_goals").insert({
          workspace_id: activeWorkspace.id,
          name: goalName.trim(),
          target_amount: parseFloat(goalAmount),
          current_amount: 0,
          monthly_contribution: parseFloat(goalMonthly) || 0,
          priority: "high",
          is_demo: false,
        });
      }

      await supabase
        .from("profiles")
        .update({ onboarding_completed: true })
        .eq("id", userId);

      toast.success("Workspace ready! Every rupee now has a purpose.");
      setDismissed(true);
      refreshData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not complete onboarding");
    } finally {
      setSaving(false);
    }
  }

  async function handleStartDemo() {
    setSaving(true);
    await toggleDemoMode(true);
    setSaving(false);
    setDismissed(true);
  }

  return (
    <Modal
      open={open}
      onClose={() => setDismissed(true)}
      title={`Welcome to Money · Step ${step} of 6`}
      description="Set up your personal finance OS in under 60 seconds, or explore with sample data."
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5, 6].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                s <= step ? "bg-[var(--accent-positive)]" : "bg-[var(--bg-muted)]"
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-subtle)] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <IndianRupee className="h-4 w-4 text-[var(--accent-positive)]" />
                Every rupee has a purpose
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Money combines zero-based budgeting, exact cash-flow tracking, debt payoff math, and private AI insights. You can enter your real accounts right now or explore with realistic Indian demo data first.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button type="button" onClick={() => setStep(2)} className="w-full">
                Set up my real accounts <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={handleStartDemo}
                className="w-full"
              >
                <Sparkles className="h-4 w-4 text-[var(--accent-positive)]" />
                Explore Demo Mode first
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <Label>Primary currency (Indian numbering & April–March FY enabled by default)</Label>
              <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                <option value="INR">INR (₹) — Indian Rupee</option>
                <option value="USD">USD ($) — US Dollar</option>
                <option value="EUR">EUR (€) — Euro</option>
                <option value="GBP">GBP (£) — British Pound</option>
                <option value="AED">AED — UAE Dirham</option>
                <option value="SGD">SGD (S$) — Singapore Dollar</option>
              </Select>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Add your first bank account or cash wallet and its current balance.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Account name</Label>
                <Input value={accountName} onChange={(e) => setAccountName(e.target.value)} />
              </div>
              <div>
                <Label>Type</Label>
                <Select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as AccountType)}
                >
                  <option value="savings">Savings Account</option>
                  <option value="current">Current Account</option>
                  <option value="cash">Cash Wallet</option>
                  <option value="digital_wallet">Digital Wallet (UPI/Paytm)</option>
                  <option value="credit_card">Credit Card</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Bank / Institution</Label>
                <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
              </div>
              <div>
                <Label>Current opening balance ({currency})</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Tell Money your approximate monthly income so budget suggestions stay realistic.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Salary / Income frequency</Label>
                <Select
                  value={salaryFreq}
                  onChange={(e) =>
                    setSalaryFreq(e.target.value as "monthly" | "biweekly" | "weekly" | "irregular")
                  }
                >
                  <option value="monthly">Monthly salary</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="weekly">Weekly</option>
                  <option value="irregular">Irregular / Freelance</option>
                </Select>
              </div>
              <div>
                <Label>Expected monthly income ({currency})</Label>
                <Input
                  type="number"
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Choose the Indian budget groups you want visible (you can customize categories anytime).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {INDIAN_TEMPLATE_GROUPS.map((g) => {
                const active = selectedGroups.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleGroup(g)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "border-[var(--accent-positive)] bg-[var(--accent-positive-soft)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                    }`}
                  >
                    <span>{g}</span>
                    {active && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-positive)]" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Create your first savings goal (optional).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>Goal name</Label>
                <Input value={goalName} onChange={(e) => setGoalName(e.target.value)} />
              </div>
              <div>
                <Label>Target amount</Label>
                <Input
                  type="number"
                  value={goalAmount}
                  onChange={(e) => setGoalAmount(e.target.value)}
                />
              </div>
              <div>
                <Label>Monthly contribution</Label>
                <Input
                  type="number"
                  value={goalMonthly}
                  onChange={(e) => setGoalMonthly(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {step > 1 && (
          <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
            <Button
              type="button"
              variant="ghost"
              onClick={() => (step > 1 ? setStep(step - 1) : setDismissed(true))}
            >
              Back
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() => void handleFinish(true)}
              >
                Skip setup
              </Button>
              {step < 6 ? (
                <Button type="button" onClick={() => setStep(step + 1)}>
                  Next <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="positive"
                  disabled={saving}
                  onClick={() => void handleFinish(false)}
                >
                  {saving ? "Launching..." : "Launch my dashboard"}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
