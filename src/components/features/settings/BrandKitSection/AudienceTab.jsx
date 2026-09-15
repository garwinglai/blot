"use client";

import CustomerDataSection from "./CustomerDataSection";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Brand Kit → Audience. Thin wrapper (mirrors BusinessTab) hosting the
 * first-party customer data Meta targeting is built from: saved lists and the
 * custom audiences derived from them. Brand Kit is a panel, so "connect Meta"
 * links open Settings on that tab rather than switching an in-panel tab.
 *
 * Not the Avatar tab. This holds targeting assets (uploaded lists, lookalike
 * seeds, exclusions). Avatar holds what Blot knows about the buyer.
 */
export default function AudienceTab() {
  const { openPanel } = useWorkspace();
  const handleSwitchTab = (tab) => openPanel("settings", { tab });
  return <CustomerDataSection onSwitchTab={handleSwitchTab} />;
}
