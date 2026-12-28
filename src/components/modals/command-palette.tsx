"use client";

import React, { useEffect } from "react";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useMoney } from "@/components/providers/money-provider";
import {
  LayoutDashboard,
  PieChart,
  ArrowLeftRight,
  Landmark,
  Target,
  BarChart3,
  CreditCard,
  Repeat,
  TrendingUp,
  Sparkles,
  Settings,
  Plus,
  Eye,
  Moon,
  Search,
} from "lucide-react";

const NAV_COMMANDS = [
  { href: "/overview", label: "Overview Dashboard", icon: LayoutDashboard },
  { href: "/budget", label: "My Budget (Zero-Based)", icon: PieChart },
  { href: "/transactions", label: "Transactions Ledger", icon: ArrowLeftRight },
  { href: "/accounts", label: "Accounts & Wallets", icon: Landmark },
  { href: "/goals", label: "Savings Goals", icon: Target },
  { href: "/reports", label: "Reports, Calendar & What-If", icon: BarChart3 },
  { href: "/debts", label: "Debts & Loans", icon: CreditCard },
  { href: "/subscriptions", label: "Subscriptions & Bills", icon: Repeat },
  { href: "/investments", label: "Investments & Net Worth", icon: TrendingUp },
  { href: "/assistant", label: "AI Money Assistant", icon: Sparkles },
  { href: "/settings", label: "Settings & Data Backup", icon: Settings },
];

export function CommandPalette() {
  const router = useRouter();
  const {
    commandOpen,
    setCommandOpen,
    setQuickAddOpen,
    togglePrivacyMode,
    toggleTheme,
    accounts,
    categories,
    transactions,
    goals,
    fmt,
    fmtDate,
  } = useMoney();

  useEffect(() => {
    if (!commandOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCommandOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commandOpen, setCommandOpen]);

  if (!commandOpen) return null;

  const go = (href: string) => {
    setCommandOpen(false);
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/45 backdrop-blur-[2px]"
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="Command Menu" className="w-full">
          <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
            <Search className="h-4 w-4 text-[var(--text-muted)]" />
            <Command.Input
              autoFocus
              placeholder="Search transactions, accounts, categories, goals, or jump..."
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
              ESC
            </kbd>
          </div>
          <Command.List className="max-h-[60vh] overflow-y-auto p-2 space-y-2">
            <Command.Empty className="py-8 text-center text-xs text-[var(--text-muted)]">
              No matching results found.
            </Command.Empty>

            <Command.Group heading="Quick Actions" className="text-[11px] font-medium text-[var(--text-muted)] px-2">
              <Command.Item
                onSelect={() => {
                  setCommandOpen(false);
                  setQuickAddOpen(true);
                }}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[var(--accent-positive)]" />
                <span>Add new transaction</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setCommandOpen(false);
                  void togglePrivacyMode();
                }}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Eye className="h-4 w-4" />
                <span>Toggle Privacy Mode (hide/show amounts)</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setCommandOpen(false);
                  void toggleTheme();
                }}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Moon className="h-4 w-4" />
                <span>Switch Light / Dark theme</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Navigation" className="text-[11px] font-medium text-[var(--text-muted)] px-2">
              {NAV_COMMANDS.map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.href}
                    onSelect={() => go(item.href)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Icon className="h-4 w-4 text-[var(--text-secondary)]" />
                    <span>{item.label}</span>
                  </Command.Item>
                );
              })}
            </Command.Group>

            {accounts.length > 0 && (
              <Command.Group heading="Accounts" className="text-[11px] font-medium text-[var(--text-muted)] px-2">
                {accounts.slice(0, 8).map((a) => (
                  <Command.Item
                    key={a.id}
                    value={`account ${a.name} ${a.institution} ${a.type}`}
                    onSelect={() => go("/accounts")}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <span>{a.name}</span>
                    <span className="money-num text-xs text-[var(--text-secondary)]">
                      {fmt(a.current_balance)}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {categories.length > 0 && (
              <Command.Group heading="Budget Categories" className="text-[11px] font-medium text-[var(--text-muted)] px-2">
                {categories.slice(0, 12).map((c) => (
                  <Command.Item
                    key={c.id}
                    value={`category ${c.name}`}
                    onSelect={() => go("/budget")}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: c.color }}
                    />
                    <span>{c.name}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {goals.length > 0 && (
              <Command.Group heading="Savings Goals" className="text-[11px] font-medium text-[var(--text-muted)] px-2">
                {goals.map((g) => (
                  <Command.Item
                    key={g.id}
                    value={`goal ${g.name}`}
                    onSelect={() => go("/goals")}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <span>{g.name}</span>
                    <span className="money-num text-xs text-[var(--text-secondary)]">
                      {fmt(g.current_amount)} / {fmt(g.target_amount)}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {transactions.length > 0 && (
              <Command.Group heading="Recent Transactions" className="text-[11px] font-medium text-[var(--text-muted)] px-2">
                {transactions.slice(0, 15).map((tx) => (
                  <Command.Item
                    key={tx.id}
                    value={`tx ${tx.description} ${tx.merchant_name} ${tx.notes} ${tx.amount}`}
                    onSelect={() => go("/transactions")}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <div className="truncate pr-2">
                      <span>{tx.merchant_name || tx.description}</span>
                      <span className="ml-2 text-xs text-[var(--text-muted)]">
                        {fmtDate(tx.transaction_date)}
                      </span>
                    </div>
                    <span className="money-num text-xs font-medium">
                      {fmt(tx.amount)}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
