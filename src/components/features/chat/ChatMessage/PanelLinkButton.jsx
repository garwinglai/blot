"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import ActionTab, { linkText } from "./ActionTab";

/**
 * A button in Blot's message that opens a panel ("Add product website link").
 *
 * The same row as the reply tabs, so opening a panel and sending a reply sit side by side
 * as equal choices ("Add product website link" or "Use an Instant Form") rather than one
 * reading as the default. It never goes stale: a panel can be opened from any message.
 */
export default function PanelLinkButton({ panel, panelData, children }) {
  const { openPanel } = useWorkspace();
  return <ActionTab label={linkText(children).trim()} onClick={() => openPanel(panel, panelData ?? undefined)} />;
}
