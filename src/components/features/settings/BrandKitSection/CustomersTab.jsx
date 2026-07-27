"use client";

import CustomerDataSection from "./CustomerDataSection";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Brand Kit → Customers tab. Thin wrapper (mirrors BusinessTab) that hosts the
 * customer-data management view. Brand Kit is a panel, so "connect Meta" links
 * open the Settings panel on its Integrations tab rather than switching an
 * in-panel tab.
 */
export default function CustomersTab() {
  const { openPanel } = useWorkspace();
  const handleSwitchTab = (tab) => openPanel("settings", { tab });
  return <CustomerDataSection onSwitchTab={handleSwitchTab} />;
}
