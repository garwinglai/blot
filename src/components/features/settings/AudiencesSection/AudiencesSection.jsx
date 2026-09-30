"use client";

import CustomerDataSection from "./CustomerDataSection";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Settings → Audiences: the customer lists Meta builds audiences from (past
 * customers, lookalike seeds, exclusions). Moved out of the brand kit
 * 2026-09-30, since it is account plumbing next to Integrations rather than
 * anything Blot writes ads from.
 */
export default function AudiencesSection() {
  const { openPanel } = useWorkspace();
  return <CustomerDataSection onSwitchTab={(tab) => openPanel("settings", { tab })} />;
}
