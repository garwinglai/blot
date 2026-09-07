"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * What happens when a checklist item is clicked. Shared by the corner pill and
 * the welcome tour so both navigate identically.
 *
 * Returns a handler that reports whether it acted (false for already-completed
 * items). The pill uses that to leave done items inert.
 */
export function useChecklistItemAction(onMarkComplete) {
  const { openPanel, setChecklistPrefill } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const isOnHome = pathname === "/home" || pathname.startsWith("/home/");

  return useCallback((item) => {
    if (item.completed) return false;

    if (item.action === "panel") {
      openPanel(item.panel, item.panelData);
      if (item.key) onMarkComplete?.(item.key);
      // The tab has to ride the URL too, or an item pointing at a tabbed panel
      // lands on whatever tab that panel falls back to.
      if (!isOnHome) {
        const tab = item.panelData?.tab ? `&tab=${item.panelData.tab}` : "";
        router.push(`/home?panel=${item.panel}${tab}`);
      }
    } else if (item.action === "prefill") {
      // PersistentChatPanel consumes this: it drops the welcome view and
      // prefills the composer with the prompt.
      setChecklistPrefill({ prompt: item.prompt, key: item.key });
      if (!isOnHome) router.push("/home");
    } else {
      return false;
    }
    return true;
  }, [openPanel, setChecklistPrefill, onMarkComplete, isOnHome, router]);
}
