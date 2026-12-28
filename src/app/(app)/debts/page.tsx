"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import {
  calculateEmi,
  compareEarlyRepayment,
  simulateDebtPayoff,
  type PayoffStrategy,
} from "@/lib/finance/debt-engine";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { Debt, DebtType } from "@/lib/finance/types";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { toast } from "sonner";
import { Plus, CreditCard, Calculator, TrendingDown } from "lucide-react";

export default function DebtsPage() {
  const {
    debts,
    accounts,
    activeWorkspace,
    isDemo,
    fmt,
    fmtDate,
    refreshData,
    canWrite,
  } = useMoney();

  const [tab, setTab] = useState<"loans" | "calculator" | "strategy">("loans");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Debt | null>(null);
  const [name, setName] = useState("");
  const [debtType, setDebtType] = useState<DebtType>("personal_loan");
  const [lender, setLender] = useState("");
  const [principal, setPrincipal] = useState("");
  const [outstanding, setOutstanding] = useState("");
  const [rate, setRate] = useState("9.5");
  const [tenure, setTenure] = useState("36");
  const [emi, setEmi] = useState("");

  // Payment modal
  const [payDebt, setPayDebt] = useState<Debt | null>(null);
  const [payAmt, setPayAmt] = useState("");
  const [payAccountId, setPayAccountId] = useState("");

  // Calculator state
  const [calcPrincipal, setCalcPrincipal] = useState("500000");
  const [calcRate, setCalcRate] = useState("9.0");
  const [calcTenure, setCalcTenure] = useState("48");
  const [calcExtra, setCalcExtra] = useState("3000");
  const [calcLumpSum, setCalcLumpSum] = useState("0");

  // Payoff strategy state
  const [strategy, setStrategy] = useState<PayoffStrategy>("avalanche");
  const [extraPool, setExtraPool] = useState("5000");
  const [saving, setSaving] = useState(false);

  const activeDebts = useMemo(
    () => debts.filter((d) => !d.is_archived),
    [debts]
  );

  const totals = useMemo(() => {
    const totalOut = activeDebts.reduce((s, d) => s + d.outstanding_amount, 0);
    const totalEmi = activeDebts.reduce((s, d) => s + d.emi_amount, 0);
    const weightedRate =
      totalOut > 0
        ? activeDebts.reduce((s, d) => s + d.outstanding_amount * d.interest_rate, 0) / totalOut
        : 0;
    return { totalOut, totalEmi, weightedRate: Math.round(weightedRate * 100) / 100 };
  }, [activeDebts]);

  const calcResult = useMemo(
    () =>
      compareEarlyRepayment({
        principal: parseFloat(calcPrincipal) || 0,
        annualRatePct: parseFloat(calcRate) || 0,
        tenureMonths: Math.max(1, parseInt(calcTenure, 10) || 12),
        extraMonthly: parseFloat(calcExtra) || 0,
        lumpSumPrepayment: parseFloat(calcLumpSum) || 0,
      }),
    [calcPrincipal, calcRate, calcTenure, calcExtra, calcLumpSum]
  );

  const strategyResult = useMemo(
    () => simulateDebtPayoff(activeDebts, strategy, parseFloat(extraPool) || 0),
    [activeDebts, strategy, extraPool]
  );

  function openNew() {
    setEditing(null);
    setName("");
    setDebtType("personal_loan");
    setLender("");
    setPrincipal("");
    setOutstanding("");
    setRate("9.5");
    setTenure("36");
    setEmi("");
    setModalOpen(true);
  }

  async function handleSaveDebt(e: React.FormEvent) {
    e.preventDefault();
    const p = parseFloat(principal) || 0;
    const o = parseFloat(outstanding) || p;
    const r = parseFloat(rate) || 0;
    const t = Math.max(1, parseInt(tenure, 10) || 12);
    const computedEmi = parseFloat(emi) || calculateEmi(o, r, t);

    setSaving(true);
    const supabase = createClient();
    const payload = {
      workspace_id: activeWorkspace.id,
      name: name.trim(),
      debt_type: debtType,
      lender: lender.trim(),
      principal_amount: p,
      outstanding_amount: o,
      interest_rate: r,
      emi_amount: computedEmi,
      remaining_tenure_months: t,
      is_demo: isDemo,
    };

    const { error } = editing
      ? await supabase.from("debts").update(payload).eq("id", editing.id)
      : await supabase.from("debts").insert(payload);

    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Debt updated" : "Loan added");
    setModalOpen(false);
    refreshData();
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payDebt) return;
    const amt = parseFloat(payAmt);
    if (Number.isNaN(amt) || amt <= 0) return toast.error("Enter a positive payment amount.");
    setSaving(true);
    const supabase = createClient();
    if (payAccountId) {
      const { error } = await supabase.rpc("create_transaction_atomic", {
        p_workspace_id: activeWorkspace.id,
        p_type: "expense",
        p_amount: amt,
        p_transaction_date: new Date().toISOString().slice(0, 10),
        p_description: `${payDebt.name} payment`,
        p_merchant_name: payDebt.lender || payDebt.name,
        p_category_id: null,
        p_account_id: payAccountId,
        p_transfer_account_id: null,
        p_payment_method: "auto_debit",
        p_notes: "Debt payment",
        p_is_cleared: true,
        p_is_recurring: false,
        p_import_hash: null,
        p_is_demo: isDemo,
        p_splits: [],
        p_tag_names: ["debt-payment"],
        p_goal_id: null,
        p_debt_id: payDebt.id,
      });
      setSaving(false);
      if (error) return toast.error(error.message);
    } else {
      await supabase.from("debt_payments").insert({
        workspace_id: activeWorkspace.id,
        debt_id: payDebt.id,
        amount: amt,
        principal_component: amt,
        interest_component: 0,
        is_demo: isDemo,
      });
      await supabase
        .from("debts")
        .update({ outstanding_amount: Math.max(0, payDebt.outstanding_amount - amt) })
        .eq("id", payDebt.id);
      setSaving(false);
    }

    toast.success(`Payment of ${fmt(amt)} applied to ${payDebt.name}`);
    setPayDebt(null);
    refreshData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Debts &amp; Loans</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Amortization schedules, Snowball vs Avalanche strategies, and early payoff math.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => setTab("loans")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === "loans" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" /> My Debts
            </button>
            <button
              type="button"
              onClick={() => setTab("calculator")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === "calculator" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              <Calculator className="h-3.5 w-3.5" /> EMI &amp; Prepay
            </button>
            <button
              type="button"
              onClick={() => setTab("strategy")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === "strategy" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
              }`}
            >
              <TrendingDown className="h-3.5 w-3.5" /> Snowball / Avalanche
            </button>
          </div>
          {canWrite && (
            <Button size="sm" onClick={openNew}>
              <Plus className="h-4 w-4" /> Add debt
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Total Outstanding Debt</CardDescription>
            <CardTitle className="text-xl money-num text-[var(--accent-negative)]">
              {fmt(totals.totalOut)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Monthly EMI Obligations</CardDescription>
            <CardTitle className="text-xl money-num">{fmt(totals.totalEmi)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Weighted Interest Rate</CardDescription>
            <CardTitle className="text-xl money-num">{totals.weightedRate}% p.a.</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {tab === "loans" && (
        <>
          {activeDebts.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <CreditCard className="h-8 w-8 mx-auto text-[var(--text-muted)]" />
                <div className="text-sm font-medium">No active loans or debts recorded</div>
                <p className="text-xs text-[var(--text-muted)]">
                  Add home, car, education, personal loans or credit card balances to simulate payoff timelines.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeDebts.map((d) => {
                const paidPct = Math.min(
                  100,
                  Math.max(0, Math.round(((d.principal_amount - d.outstanding_amount) / d.principal_amount) * 100))
                );
                return (
                  <Card key={d.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between">
                        <div>
                          <CardTitle>{d.name}</CardTitle>
                          <CardDescription>
                            {d.lender ? `${d.lender} · ` : ""}
                            {d.debt_type.replace("_", " ")} · {d.interest_rate}% APR
                          </CardDescription>
                        </div>
                        <Badge tone="neutral">{d.remaining_tenure_months} mo left</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-semibold money-num text-[var(--accent-negative)]">
                          {fmt(d.outstanding_amount)}
                        </span>
                        <span className="text-xs text-[var(--text-muted)] money-num">
                          EMI: {fmt(d.emi_amount)}/mo
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent-positive)]"
                          style={{ width: `${paidPct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                        <span>{paidPct}% principal repaid</span>
                        <span>Start: {fmtDate(d.start_date)}</span>
                      </div>
                      {canWrite && (
                        <div className="flex gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setPayDebt(d);
                              setPayAmt(String(d.emi_amount || 5000));
                              setPayAccountId(accounts[0]?.id ?? "");
                            }}
                          >
                            Record payment
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditing(d);
                              setName(d.name);
                              setDebtType(d.debt_type);
                              setLender(d.lender);
                              setPrincipal(String(d.principal_amount));
                              setOutstanding(String(d.outstanding_amount));
                              setRate(String(d.interest_rate));
                              setTenure(String(d.remaining_tenure_months));
                              setEmi(String(d.emi_amount));
                              setModalOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "calculator" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Loan &amp; Early Repayment Calculator</CardTitle>
              <CardDescription>Exact reducing-balance amortization math</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label>Loan principal (₹)</Label>
                <Input type="number" value={calcPrincipal} onChange={(e) => setCalcPrincipal(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Interest rate (% p.a.)</Label>
                  <Input type="number" step="0.05" value={calcRate} onChange={(e) => setCalcRate(e.target.value)} />
                </div>
                <div>
                  <Label>Tenure (months)</Label>
                  <Input type="number" value={calcTenure} onChange={(e) => setCalcTenure(e.target.value)} />
                </div>
              </div>
              <div>
                <Label>Extra monthly prepayment (₹)</Label>
                <Input type="number" value={calcExtra} onChange={(e) => setCalcExtra(e.target.value)} />
              </div>
              <div>
                <Label>One-time lump sum prepayment (₹)</Label>
                <Input type="number" value={calcLumpSum} onChange={(e) => setCalcLumpSum(e.target.value)} />
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>Standard EMI</span>
                  <strong className="money-num">{fmt(calcResult.baseline.monthlyEmi)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Total baseline interest</span>
                  <strong className="money-num">{fmt(calcResult.baseline.totalInterest)}</strong>
                </div>
                <div className="flex justify-between text-[var(--accent-positive)]">
                  <span>Interest saved</span>
                  <strong className="money-num">{fmt(calcResult.interestSaved)}</strong>
                </div>
                <div className="flex justify-between text-[var(--accent-positive)]">
                  <span>Months saved</span>
                  <strong className="money-num">{calcResult.monthsSaved} months</strong>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Amortization Schedule (With Extra Payment)</CardTitle>
              <CardDescription>First 24 months preview · Total {calcResult.accelerated.totalMonths} months</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto max-h-96">
              <table className="w-full text-xs text-right">
                <thead className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 text-left">Mo</th>
                    <th className="py-2">Opening</th>
                    <th className="py-2">EMI + Extra</th>
                    <th className="py-2">Principal</th>
                    <th className="py-2">Interest</th>
                    <th className="py-2">Closing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] money-num">
                  {calcResult.accelerated.schedule.slice(0, 24).map((row) => (
                    <tr key={row.month}>
                      <td className="py-2 text-left font-medium">{row.month}</td>
                      <td className="py-2">{fmt(row.openingBalance)}</td>
                      <td className="py-2">{fmt(row.emi + row.extraPayment)}</td>
                      <td className="py-2 text-[var(--accent-positive)]">{fmt(row.principal)}</td>
                      <td className="py-2 text-[var(--accent-negative)]">{fmt(row.interest)}</td>
                      <td className="py-2 font-medium">{fmt(row.closingBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "strategy" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Payoff Strategy Simulator</CardTitle>
              <CardDescription>Compare Snowball vs Avalanche</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Strategy</Label>
                <Select
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value as PayoffStrategy)}
                >
                  <option value="avalanche">Debt Avalanche (highest interest first)</option>
                  <option value="snowball">Debt Snowball (lowest balance first)</option>
                  <option value="custom">Custom priority</option>
                </Select>
              </div>
              <div>
                <Label>Extra monthly amount toward debt (₹)</Label>
                <Input type="number" value={extraPool} onChange={(e) => setExtraPool(e.target.value)} />
              </div>

              <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>Debt-free in</span>
                  <strong>{strategyResult.monthsToDebtFree} months</strong>
                </div>
                <div className="flex justify-between">
                  <span>Total future interest</span>
                  <strong className="money-num">{fmt(strategyResult.totalInterestPaid)}</strong>
                </div>
                <div className="flex justify-between text-[var(--accent-positive)]">
                  <span>Interest saved vs minimums</span>
                  <strong className="money-num">{fmt(strategyResult.interestSavedVsMinimum)}</strong>
                </div>
                <div className="flex justify-between text-[var(--accent-positive)]">
                  <span>Months saved</span>
                  <strong>{strategyResult.monthsSavedVsMinimum} mo</strong>
                </div>
              </div>

              <div className="space-y-1.5 text-[11px] text-[var(--text-muted)]">
                <div className="font-semibold text-[var(--text-secondary)]">Assumptions</div>
                {strategyResult.assumptions.map((a, i) => (
                  <p key={i}>• {a}</p>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Remaining Debt Payoff Curve</CardTitle>
              <CardDescription>
                Order: {strategyResult.payoffOrder.map((p) => `${p.name} (Mo ${p.payoffMonth})`).join(" → ") || "No active debt"}
              </CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={strategyResult.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                  <Tooltip formatter={(v) => fmt(Number(v ?? 0))} />
                  <Line type="monotone" dataKey="totalRemaining" name="Remaining Debt" stroke="#b91c1c" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Add/Edit Debt Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit debt" : "Add debt or loan"}>
        <form onSubmit={handleSaveDebt} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HDFC Home Loan" required />
            </div>
            <div>
              <Label>Type</Label>
              <Select value={debtType} onChange={(e) => setDebtType(e.target.value as DebtType)}>
                <option value="home_loan">Home Loan</option>
                <option value="vehicle_loan">Vehicle Loan</option>
                <option value="education_loan">Education Loan</option>
                <option value="personal_loan">Personal Loan</option>
                <option value="credit_card">Credit Card Debt</option>
                <option value="borrowed">Borrowed Money</option>
                <option value="other">Other Liability</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Lender</Label>
              <Input value={lender} onChange={(e) => setLender(e.target.value)} placeholder="e.g. SBI, HDFC" />
            </div>
            <div>
              <Label>Original principal</Label>
              <Input type="number" value={principal} onChange={(e) => setPrincipal(e.target.value)} required />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Outstanding</Label>
              <Input type="number" value={outstanding} onChange={(e) => setOutstanding(e.target.value)} required />
            </div>
            <div>
              <Label>Interest %</Label>
              <Input type="number" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} required />
            </div>
            <div>
              <Label>Months left</Label>
              <Input type="number" value={tenure} onChange={(e) => setTenure(e.target.value)} required />
            </div>
          </div>
          <div>
            <Label>Monthly EMI (leave blank to auto-calculate)</Label>
            <Input type="number" value={emi} onChange={(e) => setEmi(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>Save</Button>
          </div>
        </form>
      </Modal>

      {/* Record Debt Payment Modal */}
      <Modal open={Boolean(payDebt)} onClose={() => setPayDebt(null)} title={`Record payment · ${payDebt?.name ?? ""}`}>
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <Label>Payment amount</Label>
            <Input type="number" step="0.01" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} required />
          </div>
          <div>
            <Label>Debit from account (optional)</Label>
            <Select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)}>
              <option value="">Update balance only</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPayDebt(null)}>Cancel</Button>
            <Button type="submit" variant="positive" disabled={saving}>Record payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
