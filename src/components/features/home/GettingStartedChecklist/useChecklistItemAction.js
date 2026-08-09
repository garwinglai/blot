"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * What happens when a checklist item is clicked. Shared by the corner pill and
 * the inline welcome list so both navigate identically.
 *
 * Returns a handler that reports whether it acted (false for already-completed
 * items). The welcome list uses that to decide whether to leave the welcome
 * screen — clicking a done item shouldn't tear the screen down.
 */
export function useChecklistItemAction(onMarkComplete) {
  const { openPanel, setChecklistPrefill } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const isOnHome = pathname === "/home" || pathname.startsWith("/home/");

  return useCallback((item) => {
    if (item.completed) return false;

    if (item.action === "panel") {
      openPanel("brandkit");
      onMarkComplete?.("brand_kit_reviewed");
      if (!isOnHome) router.push("/home?panel=brandkit");
    } else if (item.action === "settings") {
      // The only "settings" item is Connect Meta, so land on Integrations
      // rather than the Account tab the panel falls back to.
      if (isOnHome) openPanel("settings", { tab: "integrations" });
      else router.push("/home?panel=settings&tab=integrations");
    } else if (item.action === "assets") {
      openPanel("assets", { fromChecklist: true });
      if (item.reviewMode) onMarkComplete?.("assets_uploaded");
      if (!isOnHome) router.push("/home?panel=assets");
    } else if (item.action === "products") {
      openPanel("products");
      onMarkComplete?.("products_reviewed");
      if (!isOnHome) router.push("/home?panel=products");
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
