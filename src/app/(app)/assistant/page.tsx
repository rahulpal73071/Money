"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useMoney } from "@/components/providers/money-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { PaymentMethod } from "@/lib/finance/types";
import { toast } from "sonner";
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  Receipt,
  FileBarChart,
  Calculator,
  Settings,
  CheckCircle2,
} from "lucide-react";

const SUGGESTED_PROMPTS = [
  "Where did my money go this month?",
  "Why am I spending more than last month?",
  "How much can I save every month?",
  "Can I afford a ₹50,000 laptop right now?",
  "Which categories are exceeding my budget?",
  "What is my current financial position?",
];

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

interface ConvSummary {
  id: string;
  title: string;
  updated_at: string;
}

export default function AssistantPage() {
  const {
    activeWorkspace,
    userId,
    aiStatus,
    accounts,
    categories,
    activeMonthKey,
    isDemo,
    fmt,
    refreshData,
    canWrite,
  } = useMoney();

  const [tab, setTab] = useState<"chat" | "planner" | "reports" | "receipt">("chat");
  const supabase = useMemo(() => createClient(), []);

  // Chat state
  const [conversations, setConversations] = useState<ConvSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  // Planner state
  const [planPrompt, setPlanPrompt] = useState(
    "Create a zero-based monthly budget for a ₹60,000 salary covering rent, groceries, bills, EMIs, and savings."
  );
  const [planLoading, setPlanLoading] = useState(false);
  const [planResult, setPlanResult] = useState<{
    totalBudget: number;
    rationale: string;
    allocations: Array<{ categoryId: string; categoryName: string; amount: number; reason: string }>;
  } | null>(null);

  // Reports state
  const [reportType, setReportType] = useState<
    "weekly_summary" | "monthly_review" | "spending_intelligence" | "savings_insights" | "cash_flow_scenarios"
  >("monthly_review");
  const [reportLoading, setReportLoading] = useState(false);
  const [reportOutput, setReportOutput] = useState<{ title: string; content: string } | null>(null);

  // Receipt reader state
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState<{
    merchant: string;
    date: string;
    totalAmount: string;
    categoryId: string;
    accountId: string;
    paymentMethod: PaymentMethod;
    items: Array<{ name: string; amount: number }>;
    confidenceNote: string;
  } | null>(null);

  useEffect(() => {
    async function loadConvs() {
      const { data } = await supabase
        .from("ai_conversations")
        .select("id, title, updated_at")
        .eq("user_id", userId)
        .eq("workspace_id", activeWorkspace.id)
        .order("updated_at", { ascending: false })
        .limit(20);
      setConversations(data ?? []);
      if (data && data.length > 0 && !activeConvId) {
        setActiveConvId(data[0].id);
      }
    }
    void loadConvs();
  }, [supabase, userId, activeWorkspace.id, activeConvId]);

  useEffect(() => {
    async function loadMessages() {
      if (!activeConvId) {
        setMessages([]);
        return;
      }
      const { data } = await supabase
        .from("ai_messages")
        .select("id, role, content, created_at")
        .eq("conversation_id", activeConvId)
        .order("created_at", { ascending: true });
      setMessages((data as ChatMsg[]) ?? []);
    }
    void loadMessages();
  }, [supabase, activeConvId]);

  async function sendChat(text?: string) {
    const content = (text ?? chatInput).trim();
    if (!content) return;
    setChatInput("");
    setChatLoading(true);
    const optimistic: ChatMsg = {
      id: `tmp-${crypto.randomUUID()}`,
      role: "user",
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          conversationId: activeConvId,
          message: content,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "AI request failed");
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        return;
      }

      if (!activeConvId && json.conversationId) {
        setActiveConvId(json.conversationId);
        setConversations((prev) => [
          {
            id: json.conversationId,
            title: content.slice(0, 60),
            updated_at: new Date().toISOString(),
          },
          ...prev,
        ]);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `ast-${crypto.randomUUID()}`,
          role: "assistant",
          content: json.reply,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch {
      toast.error("Network error contacting AI assistant");
    } finally {
      setChatLoading(false);
    }
  }

  async function clearConversation() {
    if (!activeConvId) return;
    await supabase.from("ai_conversations").delete().eq("id", activeConvId);
    setConversations((prev) => prev.filter((c) => c.id !== activeConvId));
    setActiveConvId(null);
    setMessages([]);
    toast.success("Conversation cleared");
  }

  async function handleGeneratePlan(e: React.FormEvent) {
    e.preventDefault();
    setPlanLoading(true);
    try {
      const res = await fetch("/api/ai/budget-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          prompt: planPrompt,
        }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error(json.error ?? "Could not generate plan");
      setPlanResult(json.plan);
    } finally {
      setPlanLoading(false);
    }
  }

  async function applyPlanToBudget() {
    if (!planResult || !canWrite) return;
    const rows = planResult.allocations
      .filter((a) => a.categoryId && a.amount >= 0)
      .map((a) => ({
        workspace_id: activeWorkspace.id,
        month_key: activeMonthKey,
        category_id: a.categoryId,
        assigned_amount: Math.round(a.amount * 100) / 100,
        is_demo: isDemo,
      }));
    if (rows.length === 0) return toast.error("No valid category IDs to apply.");
    const { error } = await supabase
      .from("budget_allocations")
      .upsert(rows, { onConflict: "workspace_id,month_key,category_id" });
    if (error) return toast.error(error.message);
    toast.success(`Applied ${rows.length} AI allocations to ${activeMonthKey}`);
    refreshData();
  }

  async function handleGenerateReport() {
    setReportLoading(true);
    try {
      const res = await fetch("/api/ai/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          reportType,
        }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error(json.error ?? "Report failed");
      setReportOutput({ title: json.title, content: json.content });
    } finally {
      setReportLoading(false);
    }
  }

  async function handleReceiptFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Please choose an image under 4MB.");
      return;
    }
    setReceiptLoading(true);
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onload = () => {
          const result = String(reader.result || "");
          resolve(result.split(",")[1] || "");
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/ai/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          mimeType: file.type || "image/jpeg",
          base64Data: base64,
        }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error(json.error ?? "Could not extract receipt");

      const ex = json.extracted;
      setReceiptDraft({
        merchant: ex.merchant ?? "",
        date: ex.date ?? new Date().toISOString().slice(0, 10),
        totalAmount: ex.totalAmount ? String(ex.totalAmount) : "",
        categoryId: ex.categoryId ?? categories[0]?.id ?? "",
        accountId: accounts[0]?.id ?? "",
        paymentMethod: ex.paymentMethod ?? "upi",
        items: Array.isArray(ex.items) ? ex.items : [],
        confidenceNote: ex.confidenceNote ?? "Review extracted fields before saving.",
      });
      toast.success("Receipt parsed! Verify details below before saving.");
    } finally {
      setReceiptLoading(false);
    }
  }

  async function confirmSaveReceiptTx(e: React.FormEvent) {
    e.preventDefault();
    if (!receiptDraft || !canWrite) return;
    const amt = parseFloat(receiptDraft.totalAmount);
    if (Number.isNaN(amt) || amt <= 0) return toast.error("Enter a valid total amount.");
    const { error } = await supabase.rpc("create_transaction_atomic", {
      p_workspace_id: activeWorkspace.id,
      p_type: "expense",
      p_amount: amt,
      p_transaction_date: receiptDraft.date,
      p_description: receiptDraft.merchant || "Receipt purchase",
      p_merchant_name: receiptDraft.merchant,
      p_category_id: receiptDraft.categoryId || null,
      p_account_id: receiptDraft.accountId,
      p_transfer_account_id: null,
      p_payment_method: receiptDraft.paymentMethod,
      p_notes: receiptDraft.items.map((i) => `${i.name}: ${i.amount}`).join("; "),
      p_is_cleared: true,
      p_is_recurring: false,
      p_import_hash: null,
      p_is_demo: isDemo,
      p_splits: [],
      p_tag_names: ["receipt-scan"],
    });
    if (error) return toast.error(error.message);
    toast.success("Receipt transaction saved to ledger");
    setReceiptDraft(null);
    refreshData();
  }

  const aiReady = aiStatus.hasKey && aiStatus.isEnabled;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--accent-positive)]" />
            AI Money Assistant
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Powered by your encrypted Gemini API key ({aiStatus.selectedModel}) · Grounded strictly in your real ledger.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-[var(--bg-subtle)] p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab("chat")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "chat" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
            }`}
          >
            Financial Chat
          </button>
          <button
            type="button"
            onClick={() => setTab("planner")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "planner" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
            }`}
          >
            Budget Planner
          </button>
          <button
            type="button"
            onClick={() => setTab("reports")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "reports" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
            }`}
          >
            AI Reports
          </button>
          <button
            type="button"
            onClick={() => setTab("receipt")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "receipt" ? "bg-[var(--bg-surface)] shadow-xs" : "text-[var(--text-muted)]"
            }`}
          >
            Receipt Reader
          </button>
        </div>
      </div>

      {!aiReady && (
        <Card className="border-[var(--accent-warning)] bg-[var(--accent-warning-soft)]">
          <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              <strong>Gemini AI is not enabled yet.</strong> Add and enable your personal Google Gemini API key in Settings. The rest of Money works completely without AI.
            </div>
            <Link href="/settings#gemini">
              <Button size="sm" variant="secondary">
                <Settings className="h-3.5 w-3.5" /> Configure Gemini API
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {tab === "chat" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-3">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                Conversations
              </CardTitle>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setActiveConvId(null);
                  setMessages([]);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> New
              </Button>
            </CardHeader>
            <CardContent className="space-y-1.5 max-h-[520px] overflow-y-auto">
              {conversations.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                  Start your first chat on the right.
                </p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className={`w-full text-left rounded-xl px-3 py-2 text-xs truncate cursor-pointer ${
                      activeConvId === c.id
                        ? "bg-[var(--bg-subtle)] font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/50"
                    }`}
                  >
                    {c.title}
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-9 flex flex-col min-h-[520px]">
            <CardHeader className="border-b border-[var(--border-subtle)] flex flex-row items-center justify-between py-3">
              <div>
                <CardTitle>Private Financial Assistant</CardTitle>
                <CardDescription>
                  Answers strictly from your workspace ledger · Never invents numbers
                </CardDescription>
              </div>
              {activeConvId && (
                <Button size="sm" variant="ghost" onClick={() => void clearConversation()}>
                  <Trash2 className="h-3.5 w-3.5" /> Clear chat
                </Button>
              )}
            </CardHeader>

            <CardContent className="flex-1 flex flex-col justify-between p-4 gap-4">
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <div className="py-6 space-y-4">
                    <p className="text-xs text-[var(--text-muted)] text-center">
                      Try asking one of these questions about your actual finances:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SUGGESTED_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={!aiReady || chatLoading}
                          onClick={() => void sendChat(q)}
                          className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs hover:border-[var(--accent-positive)] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs whitespace-pre-wrap leading-relaxed ${
                          m.role === "user"
                            ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                            : "bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  ))
                )}
                {chatLoading && (
                  <div className="text-xs text-[var(--text-muted)] animate-pulse">
                    Analyzing your ledger with {aiStatus.selectedModel}...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendChat();
                }}
                className="flex gap-2 pt-2 border-t border-[var(--border-subtle)]"
              >
                <Input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    aiReady
                      ? "Ask about spending, savings capacity, goals, or budget health..."
                      : "Enable Gemini API in Settings first..."
                  }
                  disabled={!aiReady || chatLoading}
                />
                <Button type="submit" disabled={!aiReady || chatLoading || !chatInput.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "planner" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[var(--accent-positive)]" />
              AI Zero-Based Budget Planner
            </CardTitle>
            <CardDescription>
              Generate suggested allocations based on your income, goals, obligations, and history — edit before applying.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleGeneratePlan} className="flex flex-col sm:flex-row gap-2">
              <Input
                value={planPrompt}
                onChange={(e) => setPlanPrompt(e.target.value)}
                placeholder="e.g. Create a budget for my monthly salary of ₹60,000"
              />
              <Button type="submit" disabled={!aiReady || planLoading}>
                {planLoading ? "Planning..." : "Generate plan"}
              </Button>
            </form>

            {planResult && (
              <div className="space-y-4 pt-2">
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs">
                  <div className="font-semibold mb-1">
                    Proposed Total: {fmt(planResult.totalBudget)}
                  </div>
                  <p className="text-[var(--text-secondary)]">{planResult.rationale}</p>
                </div>

                <div className="space-y-2">
                  {planResult.allocations.map((row, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3 text-xs"
                    >
                      <div>
                        <div className="font-medium">{row.categoryName}</div>
                        <div className="text-[var(--text-muted)]">{row.reason}</div>
                      </div>
                      <Input
                        type="number"
                        className="w-32 text-right money-num"
                        value={row.amount}
                        onChange={(e) => {
                          const next = [...planResult.allocations];
                          next[idx] = { ...next[idx], amount: parseFloat(e.target.value) || 0 };
                          setPlanResult({ ...planResult, allocations: next });
                        }}
                      />
                    </div>
                  ))}
                </div>

                {canWrite && (
                  <Button variant="positive" onClick={() => void applyPlanToBudget()}>
                    <CheckCircle2 className="h-4 w-4" /> Apply edited allocations to {activeMonthKey}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "reports" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileBarChart className="h-4 w-4 text-[var(--accent-positive)]" />
              AI Financial Reviews &amp; Spending Intelligence
            </CardTitle>
            <CardDescription>
              Deep narrative analysis grounded in your verified ledger
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <Select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as typeof reportType)}
              >
                <option value="weekly_summary">Weekly Summary</option>
                <option value="monthly_review">Monthly Financial Review</option>
                <option value="spending_intelligence">Spending Intelligence &amp; Waste Audit</option>
                <option value="savings_insights">Savings Opportunities</option>
                <option value="cash_flow_scenarios">Future Cash-Flow Scenarios</option>
              </Select>
              <Button disabled={!aiReady || reportLoading} onClick={() => void handleGenerateReport()}>
                {reportLoading ? "Generating..." : "Generate report"}
              </Button>
            </div>

            {reportOutput && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5 space-y-2">
                <div className="text-sm font-semibold">{reportOutput.title}</div>
                <div className="text-xs whitespace-pre-wrap leading-relaxed text-[var(--text-secondary)]">
                  {reportOutput.content}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "receipt" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[var(--accent-positive)]" />
              AI Receipt Reader
            </CardTitle>
            <CardDescription>
              Upload a receipt image to extract merchant, date, total &amp; items — confirm before saving.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={!aiReady || receiptLoading}
              onChange={handleReceiptFile}
            />
            {receiptLoading && (
              <p className="text-xs text-[var(--text-muted)]">Reading receipt with Gemini Vision...</p>
            )}

            {receiptDraft && (
              <form onSubmit={confirmSaveReceiptTx} className="space-y-4 rounded-2xl border border-[var(--border-subtle)] p-4">
                <Badge tone="warning">{receiptDraft.confidenceNote}</Badge>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <Label>Merchant</Label>
                    <Input
                      value={receiptDraft.merchant}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, merchant: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <Label>Date</Label>
                    <Input
                      type="date"
                      value={receiptDraft.date}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, date: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <Label>Total Amount</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={receiptDraft.totalAmount}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, totalAmount: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label>Account</Label>
                    <Select
                      value={receiptDraft.accountId}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, accountId: e.target.value })}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Category</Label>
                    <Select
                      value={receiptDraft.categoryId}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, categoryId: e.target.value })}
                    >
                      <option value="">Uncategorized</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </Select>
                  </div>
                </div>
                {receiptDraft.items.length > 0 && (
                  <div className="text-xs text-[var(--text-muted)]">
                    Extracted items: {receiptDraft.items.map((i) => `${i.name} (${i.amount})`).join(", ")}
                  </div>
                )}
                <Button type="submit" variant="positive" disabled={!canWrite}>
                  Confirm &amp; save transaction
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
