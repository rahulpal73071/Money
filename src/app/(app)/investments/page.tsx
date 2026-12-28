"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { parseCsvText } from "@/lib/finance/csv";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import type { AssetClass, InvestmentAsset } from "@/lib/finance/types";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { toast } from "sonner";
import { Plus, TrendingUp, Upload, RefreshCw } from "lucide-react";

const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  stocks: "Stocks",
  mutual_funds: "Mutual Funds",
  etfs: "ETFs",
  gold: "Gold / SGB",
  fixed_deposit: "Fixed Deposits",
  ppf: "PPF",
  epf: "EPF",
  nps: "NPS",
  crypto: "Crypto",
  real_estate: "Real Estate",
  other: "Other Assets",
};

const PALETTE = [
  "#15803d",
  "#2563eb",
  "#ca8a04",
  "#7c3aed",
  "#0891b2",
  "#ea580c",
  "#db2777",
  "#475569",
];

export default function InvestmentsPage() {
  const {
    investments,
    accounts,
    netWorthMetrics,
    activeWorkspace,
    isDemo,
    fmt,
    fmtDate,
    refreshData,
    canWrite,
  } = useMoney();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InvestmentAsset | null>(null);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [assetClass, setAssetClass] = useState<AssetClass>("mutual_funds");
  const [quantity, setQuantity] = useState("1");
  const [avgBuy, setAvgBuy] = useState("");
  const [currPrice, setCurrPrice] = useState("");
  const [accountId, setAccountId] = useState("");

  const [valTarget, setValTarget] = useState<InvestmentAsset | null>(null);
  const [newValPrice, setNewValPrice] = useState("");

  const [importOpen, setImportOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeHoldings = useMemo(
    () => investments.filter((i) => !i.is_archived),
    [investments]
  );

  const portfolio = useMemo(() => {
    const invested = activeHoldings.reduce((s, a) => s + a.invested_amount, 0);
    const current = activeHoldings.reduce((s, a) => s + a.current_value, 0);
    const gain = current - invested;
    const gainPct = invested > 0 ? Math.round((gain / invested) * 10000) / 100 : 0;

    const byClass: Record<string, number> = {};
    for (const h of activeHoldings) {
      byClass[h.asset_class] = (byClass[h.asset_class] ?? 0) + h.current_value;
    }
    const allocationData = Object.entries(byClass).map(([cls, value], idx) => ({
      name: ASSET_CLASS_LABELS[cls as AssetClass] ?? cls,
      value,
      color: PALETTE[idx % PALETTE.length],
    }));

    return { invested, current, gain, gainPct, allocationData };
  }, [activeHoldings]);

  function openNew() {
    setEditing(null);
    setName("");
    setSymbol("");
    setAssetClass("mutual_funds");
    setQuantity("1");
    setAvgBuy("");
    setCurrPrice("");
    setAccountId("");
    setModalOpen(true);
  }

  async function handleSaveAsset(e: React.FormEvent) {
    e.preventDefault();
    const qty = Math.max(0, parseFloat(quantity) || 0);
    const buy = Math.max(0, parseFloat(avgBuy) || 0);
    const cur = Math.max(0, parseFloat(currPrice) || buy);
    const invested = Math.round(qty * buy * 100) / 100;
    const value = Math.round(qty * cur * 100) / 100;

    setSaving(true);
    const supabase = createClient();
    const payload = {
      workspace_id: activeWorkspace.id,
      account_id: accountId || null,
      name: name.trim(),
      symbol: symbol.trim().toUpperCase(),
      asset_class: assetClass,
      quantity: qty,
      average_buy_price: buy,
      current_price: cur,
      invested_amount: invested,
      current_value: value,
      last_valued_at: new Date().toISOString(),
      is_demo: isDemo,
    };

    const { error } = editing
      ? await supabase.from("investment_assets").update(payload).eq("id", editing.id)
      : await supabase.from("investment_assets").insert(payload);

    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Holding updated" : "Holding added");
    setModalOpen(false);
    refreshData();
  }

  async function handleUpdateValuation(e: React.FormEvent) {
    e.preventDefault();
    if (!valTarget) return;
    const price = parseFloat(newValPrice);
    if (Number.isNaN(price) || price < 0) return toast.error("Enter a valid unit price.");
    const newVal = Math.round(valTarget.quantity * price * 100) / 100;
    const supabase = createClient();
    await supabase
      .from("investment_assets")
      .update({
        current_price: price,
        current_value: newVal,
        last_valued_at: new Date().toISOString(),
      })
      .eq("id", valTarget.id);

    await supabase.from("investment_transactions").insert({
      workspace_id: activeWorkspace.id,
      asset_id: valTarget.id,
      type: "valuation_update",
      quantity: valTarget.quantity,
      price_per_unit: price,
      total_amount: newVal,
      is_demo: isDemo,
    });

    toast.success(`Updated ${valTarget.name} valuation to ${fmt(newVal)}`);
    setValTarget(null);
    refreshData();
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const rows = parseCsvText(await file.text());
    if (rows.length < 2) return toast.error("CSV needs header + at least one row (Name, Class, Qty, BuyPrice, CurrentPrice).");

    const supabase = createClient();
    let count = 0;
    for (let i = 1; i < rows.length; i++) {
      const [hName, hClass, hQty, hBuy, hCur] = rows[i];
      if (!hName) continue;
      const qty = parseFloat(hQty) || 1;
      const buy = parseFloat(hBuy) || 0;
      const cur = parseFloat(hCur) || buy;
      const validClass = (Object.keys(ASSET_CLASS_LABELS).includes(hClass)
        ? hClass
        : "other") as AssetClass;

      const { error } = await supabase.from("investment_assets").insert({
        workspace_id: activeWorkspace.id,
        name: hName,
        asset_class: validClass,
        quantity: qty,
        average_buy_price: buy,
        current_price: cur,
        invested_amount: Math.round(qty * buy * 100) / 100,
        current_value: Math.round(qty * cur * 100) / 100,
        is_demo: isDemo,
      });
      if (!error) count++;
    }
    toast.success(`Imported ${count} holdings`);
    setImportOpen(false);
    refreshData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Investments &amp; Net Worth</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Manual portfolio tracking &amp; CSV imports · Values update when you record manual valuations (no live ticker guesses).
          </p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="h-3.5 w-3.5" /> CSV import
            </Button>
            <Button size="sm" onClick={openNew}>
              <Plus className="h-4 w-4" /> Add holding
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Total Portfolio Value</CardDescription>
            <CardTitle className="text-xl money-num">{fmt(portfolio.current)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Invested: {fmt(portfolio.invested)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Unrealized Gain / Loss</CardDescription>
            <CardTitle
              className={`text-xl money-num ${
                portfolio.gain >= 0 ? "text-[var(--accent-positive)]" : "text-[var(--accent-negative)]"
              }`}
            >
              {fmt(portfolio.gain, { showSign: true })}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-muted)]">
            Return: {portfolio.gainPct}%
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Total Liabilities</CardDescription>
            <CardTitle className="text-xl money-num text-[var(--accent-negative)]">
              {fmt(netWorthMetrics.totalLiabilities)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Total Net Worth</CardDescription>
            <CardTitle className="text-xl money-num text-[var(--accent-positive)]">
              {fmt(netWorthMetrics.netWorth)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Asset Allocation</CardTitle>
            <CardDescription>Across stocks, MFs, gold, PPF/EPF/NPS &amp; FDs</CardDescription>
          </CardHeader>
          <CardContent>
            {portfolio.allocationData.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-10 text-center">
                Add holdings to see your asset allocation breakdown.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={portfolio.allocationData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {portfolio.allocationData.map((d, i) => (
                          <Cell key={i} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => fmt(Number(v ?? 0))} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5">
                  {portfolio.allocationData.map((d) => (
                    <div key={d.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                        <span>{d.name}</span>
                      </div>
                      <span className="money-num font-medium">{fmt(d.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Holdings</CardTitle>
            <CardDescription>Manual valuations &amp; performance</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {activeHoldings.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <TrendingUp className="h-7 w-7 mx-auto text-[var(--text-muted)]" />
                <p className="text-xs text-[var(--text-muted)]">
                  Track mutual funds, Nifty 50 index, PPF, EPF, Sovereign Gold Bonds, FDs, or real estate.
                </p>
              </div>
            ) : (
              activeHoldings.map((h) => {
                const pnl = h.current_value - h.invested_amount;
                const pnlPct =
                  h.invested_amount > 0 ? Math.round((pnl / h.invested_amount) * 1000) / 10 : 0;
                return (
                  <div
                    key={h.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{h.name}</span>
                        <Badge tone="neutral">{ASSET_CLASS_LABELS[h.asset_class]}</Badge>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5 money-num">
                        Qty {h.quantity} · Avg {fmt(h.average_buy_price)} · Valued{" "}
                        {fmtDate(h.last_valued_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-sm font-semibold money-num">{fmt(h.current_value)}</div>
                        <div
                          className={`text-xs money-num ${
                            pnl >= 0 ? "text-[var(--accent-positive)]" : "text-[var(--accent-negative)]"
                          }`}
                        >
                          {fmt(pnl, { showSign: true })} ({pnlPct}%)
                        </div>
                      </div>
                      {canWrite && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Update valuation"
                          onClick={() => {
                            setValTarget(h);
                            setNewValPrice(String(h.current_price));
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit holding" : "Add investment holding"}>
        <form onSubmit={handleSaveAsset} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Asset name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nifty 50 Index Direct" required />
            </div>
            <div>
              <Label>Asset class</Label>
              <Select value={assetClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)}>
                {Object.entries(ASSET_CLASS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Quantity / Units</Label>
              <Input type="number" step="0.0001" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
            </div>
            <div>
              <Label>Avg buy price</Label>
              <Input type="number" step="0.01" value={avgBuy} onChange={(e) => setAvgBuy(e.target.value)} required />
            </div>
            <div>
              <Label>Current price</Label>
              <Input type="number" step="0.01" value={currPrice} onChange={(e) => setCurrPrice(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Symbol (optional)</Label>
              <Input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="UTI-N50" />
            </div>
            <div>
              <Label>Linked account (optional)</Label>
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">None</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>Save holding</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(valTarget)} onClose={() => setValTarget(null)} title={`Update valuation · ${valTarget?.name ?? ""}`}>
        <form onSubmit={handleUpdateValuation} className="space-y-4">
          <div>
            <Label>Current price per unit ({valTarget?.quantity ?? 1} units)</Label>
            <Input type="number" step="0.01" value={newValPrice} onChange={(e) => setNewValPrice(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setValTarget(null)}>Cancel</Button>
            <Button type="submit" variant="positive">Update value</Button>
          </div>
        </form>
      </Modal>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import investment CSV">
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-muted)]">
            Expected columns with header row: <code>Name, Class, Quantity, BuyPrice, CurrentPrice</code>
          </p>
          <Input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} />
        </div>
      </Modal>
    </div>
  );
}
