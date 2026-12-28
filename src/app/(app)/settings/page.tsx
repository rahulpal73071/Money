"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import {
  CONFIGURABLE_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  type GeminiModelOption,
} from "@/lib/ai/models";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  Trash2,
  Users,
  Download,
  Upload,
  Shield,
  Sparkles,
  UserPlus,
  RefreshCw,
} from "lucide-react";

export default function SettingsPage() {
  const {
    userId,
    profile,
    preferences,
    workspaces,
    activeWorkspace,
    isDemo,
    toggleDemoMode,
    toggleTheme,
    togglePrivacyMode,
    theme,
    privacyMode,
    refreshData,
    fmtDate,
  } = useMoney();

  const supabase = useMemo(() => createClient(), []);

  // Profile & Preferences
  const [fullName, setFullName] = useState(profile.full_name);
  const [currency, setCurrency] = useState(preferences.currency);
  const [dateFormat, setDateFormat] = useState(preferences.date_format);
  const [numberFormat, setNumberFormat] = useState(preferences.number_format);
  const [fyStartMonth, setFyStartMonth] = useState(String(preferences.financial_year_start_month));
  const [usdRate, setUsdRate] = useState(String(preferences.exchange_rates?.USD ?? 84.5));
  const [eurRate, setEurRate] = useState(String(preferences.exchange_rates?.EUR ?? 91.2));
  const [gbpRate, setGbpRate] = useState(String(preferences.exchange_rates?.GBP ?? 107.4));
  const [notifPrefs, setNotifPrefs] = useState(preferences.notification_prefs);

  // Security password update
  const [newPassword, setNewPassword] = useState("");

  // Gemini AI Settings (fetched from /api/ai/settings)
  const [aiApiKeyInput, setAiApiKeyInput] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>(DEFAULT_GEMINI_MODEL);
  const [availableModels, setAvailableModels] = useState<GeminiModelOption[]>([
    ...CONFIGURABLE_GEMINI_MODELS,
  ]);
  const [customModel, setCustomModel] = useState("");
  const [detectingModels, setDetectingModels] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiMeta, setAiMeta] = useState<{
    hasKey: boolean;
    keyLast4: string | null;
    totalRequests: number;
    totalTokens: number;
    lastTestedAt: string | null;
    lastTestStatus: string | null;
    lastError: string | null;
    errorLogs: Array<{ timestamp: string; message: string }>;
  } | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [savingAi, setSavingAi] = useState(false);

  // Multi-user Invites & Shared Household Workspaces
  const [invites, setInvites] = useState<
    Array<{ id: string; email: string; accepted_at: string | null; expires_at: string; revoked_at: string | null }>
  >([]);
  const [totalUsersCount, setTotalUsersCount] = useState<number>(1);
  const [inviteEmail, setInviteEmail] = useState("");
  const [sharedWsName, setSharedWsName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"editor" | "viewer">("editor");
  const [membersList, setMembersList] = useState<
    Array<{ id: string; user_id: string; role: string; profile?: { full_name: string; email: string } }>
  >([]);

  async function loadAiSettings() {
    const res = await fetch("/api/ai/settings");
    if (!res.ok) return;
    const json = await res.json();
    setAiMeta(json);
    setSelectedModel(json.selectedModel || DEFAULT_GEMINI_MODEL);
    setAiEnabled(Boolean(json.isEnabled));
  }

  async function loadAccessAndWorkspaces() {
    const [invRes, profCountRes] = await Promise.all([
      supabase
        .from("user_invitations")
        .select("id, email, accepted_at, expires_at, revoked_at")
        .order("created_at", { ascending: false }),
      supabase.from("profiles").select("id", { count: "exact", head: true }),
    ]);
    setInvites(invRes.data ?? []);
    if (profCountRes.count !== null) setTotalUsersCount(profCountRes.count);

    if (activeWorkspace.kind === "shared") {
      const { data: mems } = await supabase
        .from("workspace_members")
        .select("id, user_id, role, profile:profiles(full_name, email)")
        .eq("workspace_id", activeWorkspace.id);
      setMembersList(
        (mems ?? []).map((m) => ({
          id: m.id,
          user_id: m.user_id,
          role: m.role,
          profile: Array.isArray(m.profile) ? m.profile[0] : m.profile,
        }))
      );
    } else {
      setMembersList([]);
    }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      const [aiRes, invRes, profCountRes] = await Promise.all([
        fetch("/api/ai/settings"),
        supabase
          .from("user_invitations")
          .select("id, email, accepted_at, expires_at, revoked_at")
          .order("created_at", { ascending: false }),
        supabase.from("profiles").select("id", { count: "exact", head: true }),
      ]);
      if (!active) return;

      if (aiRes.ok) {
        const json = await aiRes.json();
        setAiMeta(json);
        setSelectedModel(json.selectedModel || DEFAULT_GEMINI_MODEL);
        setAiEnabled(Boolean(json.isEnabled));
      }
      setInvites(invRes.data ?? []);
      if (profCountRes.count !== null) setTotalUsersCount(profCountRes.count);

      if (activeWorkspace.kind === "shared") {
        const { data: mems } = await supabase
          .from("workspace_members")
          .select("id, user_id, role, profile:profiles(full_name, email)")
          .eq("workspace_id", activeWorkspace.id);
        if (!active) return;
        setMembersList(
          (mems ?? []).map((m) => ({
            id: m.id,
            user_id: m.user_id,
            role: m.role,
            profile: Array.isArray(m.profile) ? m.profile[0] : m.profile,
          }))
        );
      } else {
        setMembersList([]);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [activeWorkspace.id, activeWorkspace.kind, supabase]);

  async function saveProfileAndPrefs(e: React.FormEvent) {
    e.preventDefault();
    const [pRes, prefRes] = await Promise.all([
      supabase.from("profiles").update({ full_name: fullName.trim() }).eq("id", userId),
      supabase
        .from("user_preferences")
        .update({
          currency,
          date_format: dateFormat,
          number_format: numberFormat,
          financial_year_start_month: parseInt(fyStartMonth, 10) || 4,
          exchange_rates: {
            ...preferences.exchange_rates,
            INR: 1,
            USD: parseFloat(usdRate) || 84.5,
            EUR: parseFloat(eurRate) || 91.2,
            GBP: parseFloat(gbpRate) || 107.4,
          },
          notification_prefs: notifPrefs,
        })
        .eq("user_id", userId),
    ]);
    if (pRes.error || prefRes.error) {
      toast.error(pRes.error?.message || prefRes.error?.message || "Save failed");
      return;
    }
    toast.success("Profile & regional settings saved");
    refreshData();
  }

  async function handleSaveAiSettings(e: React.FormEvent) {
    e.preventDefault();
    const finalModel = customModel.trim() || selectedModel;
    setSavingAi(true);
    const res = await fetch("/api/ai/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: aiApiKeyInput.trim() || undefined,
        selectedModel: finalModel,
        isEnabled: aiEnabled,
      }),
    });
    const json = await res.json();
    setSavingAi(false);
    if (!res.ok) return toast.error(json.error ?? "Failed to save AI settings");
    setAiApiKeyInput("");
    setSelectedModel(finalModel);
    setCustomModel("");
    toast.success("Encrypted Gemini settings saved on server");
    await loadAiSettings();
    refreshData();
  }

  async function handleTestAi() {
    const finalModel = customModel.trim() || selectedModel;
    setTestingAi(true);
    const res = await fetch("/api/ai/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: aiApiKeyInput.trim() || undefined,
        model: finalModel,
      }),
    });
    const json = await res.json();
    setTestingAi(false);
    await loadAiSettings();
    if (!res.ok) {
      return toast.error(
        json.suggestedModel
          ? `${json.error} (Try "${json.suggestedModel}" or click Detect models)`
          : (json.error ?? "Connection test failed")
      );
    }
    toast.success(`Gemini connection succeeded (${json.model})`);
  }

  async function handleDetectModels() {
    setDetectingModels(true);
    const res = await fetch("/api/ai/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: aiApiKeyInput.trim() || undefined }),
    });
    const json = await res.json();
    setDetectingModels(false);
    if (!res.ok) return toast.error(json.error ?? "Could not detect models for this key");

    const detected: GeminiModelOption[] = Array.isArray(json.models) ? json.models : [];
    if (detected.length > 0) {
      setAvailableModels(detected);
      const stillValid = detected.some((m) => m.id === selectedModel);
      const chosen = stillValid ? selectedModel : (json.recommendedModel || detected[0].id);
      setSelectedModel(chosen);
      setCustomModel("");
      toast.success(`Found ${detected.length} compatible models (selected ${chosen})`);
    }
  }

  async function handleDeleteAiKey() {
    const res = await fetch("/api/ai/settings", { method: "DELETE" });
    if (!res.ok) return toast.error("Failed to remove key");
    setAiApiKeyInput("");
    toast.success("Gemini API key deleted permanently");
    await loadAiSettings();
    refreshData();
  }

  async function handleInviteUser(e: React.FormEvent) {
    e.preventDefault();
    if (totalUsersCount >= 5) {
      return toast.error("Maximum of 5 users reached for this private Money instance.");
    }
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail) return;
    const tokenBytes = crypto.getRandomValues(new Uint8Array(16));
    const tokenHex = Array.from(tokenBytes, (b) => b.toString(16).padStart(2, "0")).join("");

    const { error } = await supabase.from("user_invitations").insert({
      email: cleanEmail,
      invite_token_hash: tokenHex,
      app_role: "member",
      invited_by: userId,
    });
    if (error) return toast.error(error.message);
    const link = `${window.location.origin}/login?email=${encodeURIComponent(cleanEmail)}`;
    await navigator.clipboard?.writeText(link).catch(() => {});
    toast.success(`Invitation created for ${cleanEmail} (link copied to clipboard)`);
    setInviteEmail("");
    void loadAccessAndWorkspaces();
  }

  async function handleCreateSharedWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!sharedWsName.trim()) return;
    const { data: ws, error } = await supabase
      .from("workspaces")
      .insert({
        name: sharedWsName.trim(),
        kind: "shared",
        currency,
        owner_id: userId,
      })
      .select("id")
      .single();
    if (error || !ws) return toast.error(error?.message ?? "Failed to create workspace");

    await supabase.from("workspace_members").insert({
      workspace_id: ws.id,
      user_id: userId,
      role: "owner",
      invited_by: userId,
    });
    await supabase.rpc("seed_workspace_indian_categories", {
      p_workspace_id: ws.id,
      p_selected_groups: null,
      p_is_demo: false,
    });
    toast.success(`Shared household workspace "${sharedWsName}" created`);
    setSharedWsName("");
    refreshData();
  }

  async function handleAddMemberToShared(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase.rpc("add_existing_user_to_workspace", {
      p_workspace_id: activeWorkspace.id,
      p_email: memberEmail.trim(),
      p_role: memberRole,
    });
    if (error) return toast.error(error.message);
    if (!data?.added) {
      return toast.error("User not registered yet. Invite them to Money first.");
    }
    toast.success(`Added ${data.full_name} as ${data.role}`);
    setMemberEmail("");
    void loadAccessAndWorkspaces();
  }

  async function handlePasswordUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) return toast.error("Minimum 8 characters required.");
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return toast.error(error.message);
    toast.success("Password updated");
    setNewPassword("");
  }

  async function handleFullJsonBackup() {
    const wsId = activeWorkspace.id;
    const [acc, grp, cat, alloc, tgt, tx, goals, debts, subs, inv] = await Promise.all([
      supabase.from("accounts").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("category_groups").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("categories").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("budget_allocations").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("budget_targets").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("transactions").select("*").eq("workspace_id", wsId).eq("is_demo", false).is("deleted_at", null),
      supabase.from("savings_goals").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("debts").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("subscriptions").select("*").eq("workspace_id", wsId).eq("is_demo", false),
      supabase.from("investment_assets").select("*").eq("workspace_id", wsId).eq("is_demo", false),
    ]);

    const backup = {
      app: "Money",
      version: 1,
      exportedAt: new Date().toISOString(),
      workspaceName: activeWorkspace.name,
      data: {
        accounts: acc.data ?? [],
        category_groups: grp.data ?? [],
        categories: cat.data ?? [],
        budget_allocations: alloc.data ?? [],
        budget_targets: tgt.data ?? [],
        transactions: tx.data ?? [],
        savings_goals: goals.data ?? [],
        debts: debts.data ?? [],
        subscriptions: subs.data ?? [],
        investment_assets: inv.data ?? [],
      },
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `money-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Full JSON backup downloaded");
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed?.app !== "Money" || !parsed?.data) {
        return toast.error("Invalid Money backup JSON file.");
      }
      const wsId = activeWorkspace.id;
      const d = parsed.data;
      if (Array.isArray(d.accounts) && d.accounts.length > 0) {
        await supabase.from("accounts").upsert(
          d.accounts.map((a: Record<string, unknown>) => ({ ...a, workspace_id: wsId, user_id: userId, is_demo: false }))
        );
      }
      if (Array.isArray(d.savings_goals) && d.savings_goals.length > 0) {
        await supabase.from("savings_goals").upsert(
          d.savings_goals.map((g: Record<string, unknown>) => ({ ...g, workspace_id: wsId, is_demo: false }))
        );
      }
      if (Array.isArray(d.debts) && d.debts.length > 0) {
        await supabase.from("debts").upsert(
          d.debts.map((x: Record<string, unknown>) => ({ ...x, workspace_id: wsId, is_demo: false }))
        );
      }
      if (Array.isArray(d.investment_assets) && d.investment_assets.length > 0) {
        await supabase.from("investment_assets").upsert(
          d.investment_assets.map((x: Record<string, unknown>) => ({ ...x, workspace_id: wsId, is_demo: false }))
        );
      }
      toast.success("Backup accounts, goals, debts & investments restored");
      refreshData();
    } catch {
      toast.error("Could not parse backup file");
    }
  }

  async function handleDeleteLiveTransactions() {
    if (!confirm("Delete ALL live transactions in this workspace? Demo data is separate. This cannot be undone.")) {
      return;
    }
    const { error } = await supabase
      .from("transactions")
      .delete()
      .eq("workspace_id", activeWorkspace.id)
      .eq("is_demo", false);
    if (error) return toast.error(error.message);
    toast.success("Live transactions cleared");
    refreshData();
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Profile, Indian regional defaults, encrypted Gemini AI configuration, shared households, and backups.
        </p>
      </div>

      {/* 1. Profile, Regional, Theme & Privacy */}
      <Card>
        <CardHeader>
          <CardTitle>Profile, Currency &amp; Regional Preferences</CardTitle>
          <CardDescription>
            Signed in as {profile.email} · Role: <strong className="capitalize">{profile.app_role}</strong>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveProfileAndPrefs} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <Label>Full name</Label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div>
                <Label>Default currency</Label>
                <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="AED">AED</option>
                  <option value="SGD">SGD (S$)</option>
                </Select>
              </div>
              <div>
                <Label>Numbering system</Label>
                <Select
                  value={numberFormat}
                  onChange={(e) => setNumberFormat(e.target.value as "indian" | "international")}
                >
                  <option value="indian">Indian (Lakhs &amp; Crores · 1,00,000)</option>
                  <option value="international">International (Millions · 100,000)</option>
                </Select>
              </div>
              <div>
                <Label>Date format</Label>
                <Select
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value as typeof dateFormat)}
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </Select>
              </div>
              <div>
                <Label>Financial year</Label>
                <Select value={fyStartMonth} onChange={(e) => setFyStartMonth(e.target.value)}>
                  <option value="4">Indian Financial Year (April – March)</option>
                  <option value="1">Calendar Year (January – December)</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <div>
                <Label>Manual Rate: 1 USD in INR</Label>
                <Input type="number" step="0.01" value={usdRate} onChange={(e) => setUsdRate(e.target.value)} />
              </div>
              <div>
                <Label>Manual Rate: 1 EUR in INR</Label>
                <Input type="number" step="0.01" value={eurRate} onChange={(e) => setEurRate(e.target.value)} />
              </div>
              <div>
                <Label>Manual Rate: 1 GBP in INR</Label>
                <Input type="number" step="0.01" value={gbpRate} onChange={(e) => setGbpRate(e.target.value)} />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-2 text-xs">
              {Object.entries(notifPrefs).map(([k, val]) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer capitalize">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => setNotifPrefs({ ...notifPrefs, [k]: e.target.checked })}
                  />
                  {k.replace("_", " ")}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => void toggleTheme()}>
                  Theme: {theme === "dark" ? "Dark" : "Warm Light"}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => void togglePrivacyMode()}>
                  Privacy Mode: {privacyMode ? "Hidden" : "Visible"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={isDemo ? "positive" : "secondary"}
                  onClick={() => void toggleDemoMode(!isDemo)}
                >
                  {isDemo ? "Disable & Clear Demo Data" : "Enable Demo Sample Data"}
                </Button>
              </div>
              <Button type="submit">Save preferences</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 2. Gemini API Configuration */}
      <Card id="gemini">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-positive)]" />
                Google Gemini AI Configuration
              </CardTitle>
              <CardDescription>
                Encrypted server-side with AES-256-GCM · Never stored in browser or returned after saving.
              </CardDescription>
            </div>
            {aiMeta?.hasKey ? (
              <Badge tone="positive">Key saved (••••{aiMeta.keyLast4})</Badge>
            ) : (
              <Badge tone="neutral">No key saved</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSaveAiSettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>
                  {aiMeta?.hasKey ? "Replace Gemini API key (leave blank to keep existing)" : "Gemini API key"}
                </Label>
                <div className="relative flex gap-2">
                  <Input
                    type={showKeyInput ? "text" : "password"}
                    value={aiApiKeyInput}
                    onChange={(e) => setAiApiKeyInput(e.target.value)}
                    placeholder={aiMeta?.hasKey ? `Saved ••••${aiMeta.keyLast4}` : "AIza... or AQ...."}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    onClick={() => setShowKeyInput((s) => !s)}
                    aria-label="Toggle API key visibility"
                  >
                    {showKeyInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>

              <div>
                <Label>Select Gemini model</Label>
                <Select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
                  {(availableModels.some((m) => m.id === selectedModel)
                    ? availableModels
                    : [{ id: selectedModel, label: selectedModel }, ...availableModels]
                  ).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <Label>Or specify custom Gemini model ID (optional)</Label>
                <Input
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="e.g. gemini-3.5-flash-lite"
                />
              </div>
              <label className="flex items-center gap-2 text-xs pb-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiEnabled}
                  onChange={(e) => setAiEnabled(e.target.checked)}
                />
                <span>Enable AI Assistant, Receipt Reader &amp; Natural Language Entry</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={savingAi}>
                  <KeyRound className="h-3.5 w-3.5" />
                  {savingAi ? "Encrypting..." : aiMeta?.hasKey ? "Save / Replace key" : "Save key"}
                </Button>
                <Button type="button" variant="secondary" disabled={testingAi} onClick={() => void handleTestAi()}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {testingAi ? "Testing..." : "Test connection"}
                </Button>
                <Button type="button" variant="secondary" disabled={detectingModels} onClick={() => void handleDetectModels()}>
                  <RefreshCw className={`h-3.5 w-3.5 ${detectingModels ? "animate-spin" : ""}`} />
                  {detectingModels ? "Detecting..." : "Detect models"}
                </Button>
                {aiMeta?.hasKey && (
                  <Button type="button" variant="ghost" onClick={() => void handleDeleteAiKey()}>
                    <Trash2 className="h-3.5 w-3.5 text-[var(--accent-negative)]" />
                    Delete key
                  </Button>
                )}
              </div>

              {aiMeta && (
                <div className="text-[11px] text-[var(--text-muted)]">
                  Requests: {aiMeta.totalRequests} · Tokens: {aiMeta.totalTokens.toLocaleString("en-IN")} · Status:{" "}
                  <strong className="capitalize">{aiMeta.lastTestStatus ?? "untested"}</strong>
                </div>
              )}
            </div>
          </form>

          {aiMeta?.errorLogs && aiMeta.errorLogs.length > 0 && (
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
              <div className="text-xs font-semibold">Recent AI Error Logs</div>
              {aiMeta.errorLogs.slice(0, 4).map((e, i) => (
                <div key={i} className="text-[11px] text-[var(--accent-negative)]">
                  {fmtDate(e.timestamp)}: {e.message}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Multi-User Access (Max 5) & Shared Household Budgets */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                Private Users &amp; Shared Household Workspaces
              </CardTitle>
              <CardDescription>
                Maximum 5 user accounts · Shared household budgets stay strictly separate from personal accounts.
              </CardDescription>
            </div>
            <Badge tone="neutral">{totalUsersCount} / 5 users</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {profile.app_role === "owner" && (
            <div className="space-y-3">
              <form onSubmit={handleInviteUser} className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite family member email (e.g. partner@gmail.com)"
                  required
                />
                <Button type="submit" disabled={totalUsersCount >= 5}>
                  <UserPlus className="h-3.5 w-3.5" /> Create invite
                </Button>
              </form>
              {invites.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  {invites.slice(0, 5).map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <span>{inv.email}</span>
                      <Badge tone={inv.accepted_at ? "positive" : "warning"}>
                        {inv.accepted_at ? "Joined" : "Pending invite"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
            <div className="text-xs font-semibold">Shared Household Workspaces ({workspaces.filter((w) => w.kind === "shared").length})</div>
            <form onSubmit={handleCreateSharedWorkspace} className="flex flex-col sm:flex-row gap-2">
              <Input
                value={sharedWsName}
                onChange={(e) => setSharedWsName(e.target.value)}
                placeholder="New shared budget name (e.g. Home Household)"
              />
              <Button type="submit" variant="secondary">
                Create shared budget
              </Button>
            </form>

            {activeWorkspace.kind === "shared" && activeWorkspace.role === "owner" && (
              <form onSubmit={handleAddMemberToShared} className="flex flex-col sm:flex-row gap-2 pt-2">
                <Input
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="Add existing Money user by email"
                  required
                />
                <Select
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as "editor" | "viewer")}
                  className="sm:w-32"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </Select>
                <Button type="submit">Add member</Button>
              </form>
            )}

            {membersList.length > 0 && (
              <div className="space-y-1.5 text-xs">
                {membersList.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3 py-2"
                  >
                    <span>{m.profile?.full_name || m.profile?.email || m.user_id}</span>
                    <Badge tone="neutral" className="capitalize">
                      {m.role}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 4. Security, Backup, Restore & Data Deletion */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4" /> Account Security
            </CardTitle>
            <CardDescription>Change password or manage session</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handlePasswordUpdate} className="flex gap-2">
              <Input
                type="password"
                minLength={8}
                placeholder="New password (8+ chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <Button type="submit" variant="secondary">
                Update
              </Button>
            </form>
            <form action="/auth/signout" method="post">
              <Button type="submit" variant="outline" className="w-full">
                Sign out of Money
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Backup, Restore &amp; Deletion</CardTitle>
            <CardDescription>Full workspace JSON backup &amp; safe cleanup</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => void handleFullJsonBackup()}>
                <Download className="h-3.5 w-3.5" /> Download JSON backup
              </Button>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium cursor-pointer hover:bg-[var(--bg-subtle)]">
                <Upload className="h-3.5 w-3.5" /> Restore JSON
                <input type="file" accept=".json,application/json" className="hidden" onChange={handleRestoreBackup} />
              </label>
            </div>
            <div className="pt-2 border-t border-[var(--border-subtle)]">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void handleDeleteLiveTransactions()}
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear live transactions
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
