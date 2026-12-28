"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig, motion } from "framer-motion";
import { useMoney } from "@/components/providers/money-provider";
import { QuickTransactionModal } from "@/components/modals/quick-transaction-modal";
import { CommandPalette } from "@/components/modals/command-palette";
import { OnboardingWizard } from "@/components/modals/onboarding-wizard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  Search,
  Eye,
  EyeOff,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  IndianRupee,
  MoreHorizontal,
  LogOut,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/budget", label: "My Budget", icon: PieChart },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/accounts", label: "Accounts", icon: Landmark },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/debts", label: "Debts & Loans", icon: CreditCard },
  { href: "/subscriptions", label: "Subscriptions", icon: Repeat },
  { href: "/investments", label: "Investments", icon: TrendingUp },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/settings", label: "Settings", icon: Settings },
];

const MOBILE_PRIMARY = NAV_ITEMS.slice(0, 4);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    profile,
    workspaces,
    activeWorkspace,
    isDemo,
    privacyMode,
    togglePrivacyMode,
    theme,
    toggleTheme,
    switchWorkspace,
    toggleDemoMode,
    quickAddOpen,
    setQuickAddOpen,
    setCommandOpen,
  } = useMoney();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? "w-[74px]" : "w-[244px]"
        }`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-[var(--border-subtle)]">
          <Link href="/overview" className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] flex items-center justify-center shrink-0">
              <IndianRupee className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <div className="text-sm font-semibold tracking-tight leading-none">Money</div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                  Every rupee has a purpose
                </div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Workspace Switcher */}
        {!collapsed && workspaces.length > 0 && (
          <div className="px-3 pt-3 pb-1">
            <select
              aria-label="Active workspace"
              value={activeWorkspace.id}
              onChange={(e) => void switchWorkspace(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.kind === "shared" ? "Household" : "Private"})
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-[var(--accent-positive)]" : "text-[var(--text-muted)]"
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-3 space-y-2">
          {!collapsed && (
            <div className="flex items-center justify-between px-1">
              <div className="truncate">
                <div className="text-xs font-medium truncate">
                  {profile.full_name || profile.email}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] capitalize">
                  {profile.app_role}
                </div>
              </div>
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-negative)] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="no-print sticky top-0 z-30 h-16 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/90 backdrop-blur-md px-4 lg:px-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/overview" className="lg:hidden flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] flex items-center justify-center">
                <IndianRupee className="h-4 w-4" />
              </div>
              <span className="font-semibold text-sm">Money</span>
            </Link>

            {isDemo && (
              <div className="flex items-center gap-1.5">
                <Badge tone="warning">Demo Mode</Badge>
                <button
                  type="button"
                  onClick={() => void toggleDemoMode(false)}
                  className="text-xs underline text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Switch to live data
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search Money...</span>
              <kbd className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px]">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Global search"
              className="sm:hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void togglePrivacyMode()}
              title={privacyMode ? "Show amounts" : "Hide amounts (Privacy mode)"}
              aria-label="Toggle privacy mode"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void toggleTheme()}
              title="Toggle light/dark mode"
              aria-label="Toggle theme"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <Button
              size="sm"
              onClick={() => setQuickAddOpen(true)}
              className="hidden sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              Add transaction
            </Button>
          </div>
        </header>

        {/* Page Content */}
        <MotionConfig reducedMotion="user">
          <motion.main
            key={pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="flex-1 px-4 lg:px-7 py-6 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto"
          >
            {children}
          </motion.main>
        </MotionConfig>
      </div>

      {/* Mobile Floating Add Transaction Button (one-handed thumb zone) */}
      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        aria-label="Quick add transaction"
        className="no-print lg:hidden fixed right-4 bottom-20 z-40 h-13 w-13 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] shadow-lg flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-2 py-1.5 flex items-center justify-around">
        {MOBILE_PRIMARY.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-medium ${
                active ? "text-[var(--accent-positive)]" : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label.replace("My ", "")}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-medium text-[var(--text-muted)] cursor-pointer"
        >
          <MoreHorizontal className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">All sections</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {NAV_ITEMS.slice(4).map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMoreOpen(false)}
                    className="flex flex-col items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs font-medium text-center"
                  >
                    <Icon className="h-4 w-4 text-[var(--accent-positive)]" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
            {workspaces.length > 1 && (
              <div className="pt-2">
                <select
                  value={activeWorkspace.id}
                  onChange={(e) => {
                    void switchWorkspace(e.target.value);
                    setMobileMoreOpen(false);
                  }}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} ({ws.kind})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      <QuickTransactionModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
      />
      <CommandPalette />
      <OnboardingWizard />
    </div>
  );
}
