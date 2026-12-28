"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { toast } from "sonner";
import { IndianRupee, ShieldCheck, ArrowRight, KeyRound } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialError = searchParams.get("error");
  const inviteEmail = searchParams.get("email") ?? "";

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">(
    inviteEmail ? "signup" : "signin"
  );
  const [email, setEmail] = useState(inviteEmail);
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(initialError);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setInfoMessage(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
      toast.error(error.message);
      setInfoMessage(error.message);
      return;
    }

    toast.success("Welcome back to Money.");
    const next = searchParams.get("next");
    const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/overview";
    router.push(target);
    router.refresh();
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setInfoMessage(null);
    const supabase = createClient();
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${origin}/auth/confirm`,
        data: {
          full_name: fullName.trim() || undefined,
        },
      },
    });
    setLoading(false);

    if (error) {
      const msg = error.message.includes("Database error")
        ? "Account creation blocked: registration is limited to the initial owner or invited members (max 5 users)."
        : error.message;
      toast.error(msg);
      setInfoMessage(msg);
      return;
    }

    if (data.session) {
      toast.success("Account created! Let's personalize your workspace.");
      router.push("/overview");
      router.refresh();
    } else {
      const msg = "Check your email to confirm your account before signing in.";
      toast.success(msg);
      setInfoMessage(msg);
      setMode("signin");
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setInfoMessage(null);
    const supabase = createClient();
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${origin}/auth/confirm?type=recovery`,
    });
    setLoading(false);

    if (error) {
      toast.error(error.message);
      setInfoMessage(error.message);
      return;
    }

    const msg = "If an account exists for that email, a password reset link has been sent.";
    toast.success(msg);
    setInfoMessage(msg);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 bg-[var(--bg-app)]">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-11 w-11 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] flex items-center justify-center shadow-sm">
            <IndianRupee className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Money
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Every rupee has a purpose. Private Personal Finance OS.
          </p>
        </div>

        <Card className="border-[var(--border-subtle)]">
          <CardHeader className="pb-2">
            <div className="flex rounded-xl bg-[var(--bg-subtle)] p-1 mb-3">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setInfoMessage(null);
                }}
                className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  mode === "signin"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setInfoMessage(null);
                }}
                className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  mode === "signup"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Setup / Invite
              </button>
            </div>
            <CardTitle className="text-lg">
              {mode === "signin"
                ? "Sign in to your workspace"
                : mode === "signup"
                  ? "Create owner or invited account"
                  : "Reset your password"}
            </CardTitle>
            <CardDescription>
              {mode === "signin"
                ? "Enter your email and password to continue."
                : mode === "signup"
                  ? "First user becomes the Owner. Additional users (up to 5 total) require an Owner invite."
                  : "We will send a secure recovery link to your email."}
            </CardDescription>
          </CardHeader>

          <CardContent>
            {infoMessage && (
              <div className="mb-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                {infoMessage}
              </div>
            )}

            {mode === "signin" && (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label htmlFor="password" className="mb-0">
                      Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => setMode("forgot")}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Signing in..." : "Sign in"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}

            {mode === "signup" && (
              <form onSubmit={handleSignUp} className="space-y-4">
                <div>
                  <Label htmlFor="full-name">Full name</Label>
                  <Input
                    id="full-name"
                    type="text"
                    placeholder="Rahul Pal"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="signup-email">Email</Label>
                  <Input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="signup-password">Password</Label>
                  <Input
                    id="signup-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating account..." : "Create account"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}

            {mode === "forgot" && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div>
                  <Label htmlFor="forgot-email">Email</Label>
                  <Input
                    id="forgot-email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  <KeyRound className="h-4 w-4" />
                  {loading ? "Sending link..." : "Send reset link"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setMode("signin")}
                >
                  Back to sign in
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-positive)]" />
          <span>Private instance (max 5 users) · Row-level isolated · Zero ads</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-muted)]">
          Loading Money...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
