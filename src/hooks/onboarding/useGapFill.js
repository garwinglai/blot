"use client";

import { useEffect, useRef, useState } from "react";
import { mutate } from "swr";

/**
 * Triggers brand-kit gap fill after both brand import and Shopify hydration complete.
 * Best-effort — failures are silent and don't block onboarding.
 */
export default function useGapFill(brandImport, shopifyHydrate) {
  const [status, setStatus] = useState("idle");
  const ran = useRef(false);

  const importDone = brandImport?.status === "done" || brandImport?.status === "idle";
  const hydrateDone = !shopifyHydrate || shopifyHydrate.status === "done";
  const shouldRun = importDone && hydrateDone && !ran.current;

  useEffect(() => {
    if (!shouldRun) return;
    ran.current = true;

    (async () => {
      setStatus("running");
      try {
        const res = await fetch("/api/brand-kit/gap-fill", { method: "POST" });
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            mutate("brand-kit");
          }
        }
        setStatus("done");
      } catch {
        setStatus("error");
      }
    })();
  }, [shouldRun]);

  return { status };
}
