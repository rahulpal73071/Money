import React from "react";
import { loadWorkspaceBootstrap } from "@/lib/workspace/server";
import { MoneyProvider } from "@/components/providers/money-provider";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialData = await loadWorkspaceBootstrap();

  return (
    <MoneyProvider initialData={initialData}>
      <AppShell>{children}</AppShell>
    </MoneyProvider>
  );
}
