"use client";

import CustomerDataSection from "./CustomerDataSection";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Brand Kit → Audience. Thin wrapper (mirrors BusinessTab) hosting the
 * first-party customer data Meta targeting is built from: saved lists and the
 * custom audiences derived from them. Brand Kit is a panel, so "connect Meta"
 * links open the Settings panel on its Integrations tab rather than switching
 * an in-panel tab.
 *
 * ⚠️ NOT THE SAME THING AS THE AVATAR TAB, WHICH IS WHY IT WAS RENAMED. This
 * holds targeting ASSETS (uploaded lists, lookalike seeds, exclusions); Avatar
 * holds what Blot knows about the buyer. The old label, "Customers", read like
 * the second and delivered the first.
 */
export default function AudienceTab() {
  const { openPanel } = useWorkspace();
  const handleSwitchTab = (tab) => openPanel("settings", { tab });
  return <CustomerDataSection onSwitchTab={handleSwitchTab} />;
}
