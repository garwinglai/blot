"use client";

import { useRouter } from "next/navigation";
import CustomerDataSection from "./CustomerDataSection";

/**
 * Brand Kit → Customers tab. Thin wrapper (mirrors BusinessTab) that hosts the
 * customer-data management view. Brand Kit is a panel, so "connect Meta" links
 * route to the Settings Integrations tab rather than switching an in-panel tab.
 */
export default function CustomersTab() {
  const router = useRouter();
  const handleSwitchTab = (tab) => router.push(`/settings?tab=${tab}`);
  return <CustomerDataSection onSwitchTab={handleSwitchTab} />;
}
