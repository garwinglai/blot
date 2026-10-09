"use client";

import { useEffect, useRef } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTutorialJobs } from "./useTutorialJobs";

/**
 * Opens the Products panel once, when a task reaches its products and they came
 * from the pull (the one that starts at signup, see claimLead): either the pull
 * lands while the step is on screen, or the task was just picked and the pull
 * had already finished. A reload of a task already under way opens nothing.
 */
export function useOpenPulledProducts({ hasProducts, fresh }) {
  const { openPanel } = useWorkspace();
  const jobs = useTutorialJobs();
  const sawPulling = useRef(false);
  const opened = useRef(false);
  if (jobs.products === "running") sawPulling.current = true;

  useEffect(() => {
    if (opened.current || !hasProducts) return;
    if (!sawPulling.current && !(fresh && jobs.products === "done")) return;
    opened.current = true;
    openPanel("products");
  }, [hasProducts, fresh, jobs.products, openPanel]);
}
