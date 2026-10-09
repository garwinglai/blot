"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { useTutorial } from "@/contexts/TutorialContext";
import { AD_TASK } from "@/lib/tutorial/tutorialScript";
import { sendFromTutorial } from "@/lib/tutorial/tutorialSend";
import { useProducts } from "@/hooks/products/useProducts";
import TypewriterLines from "./TypewriterLines";
import TutorialSpeaker from "./TutorialSpeaker";
import AdTaskProductStep from "./AdTaskProductStep";
import TutorialProductPicker from "./TutorialProductPicker";
import { useOpenPulledProducts } from "./useOpenPulledProducts";

/**
 * The ad task, walked live in the thread. It reads state on every render, so a
 * reload, another tab or a product added in the panel all land on the right step:
 *
 *   no product  → pull 3 from the site, or add one by hand (AdTaskProductStep)
 *   products    → pick one, and the ad request goes into chat as their message
 *   ad made     → a done line; the next message (ad_done) carries what follows
 *
 * ⚠️ PICKING A PRODUCT SENDS A REAL CHAT MESSAGE, "Generate an ad for @X" with
 * the product mention, the same as typing it. That is what makes the ad: the
 * normal creative path, with the normal credits, so the tutorial shows Blot as it
 * is rather than a demo of it.
 */
export default function TutorialAdTask({ animate }) {
  const { signals, tasksDone } = useTutorial();
  const { products, refetch } = useProducts();
  const [typed, setTyped] = useState(!animate);
  const [picked, setPicked] = useState(null);
  const hasProducts = Boolean(signals?.hasProducts) || products.length > 0;
  useOpenPulledProducts({ hasProducts, fresh: animate });

  // The pull can land while this tab was closed: the server knows before the
  // cached list does, and an empty picker would read as "no products".
  useEffect(() => {
    if (signals?.hasProducts && products.length === 0) refetch();
  }, [signals?.hasProducts, products.length, refetch]);

  const pick = (product) => {
    setPicked(product.title);
    sendFromTutorial(`Generate an ad for @${product.title}`, { products: [product.dbId], assets: [] }, "creative");
  };

  return (
    <TutorialSpeaker>
      <div className="flex flex-col gap-1.5 text-[15px] leading-relaxed text-ink">
        <TypewriterLines lines={[AD_TASK.intro]} animate={animate} onDone={() => setTyped(true)} />
      </div>
      {typed && (
        <div className="mt-3">
          {tasksDone?.ad ? (
            <p className="flex items-center gap-2 text-[13px] text-slate">
              <CheckCircleIcon className="h-4 w-4 text-plum" aria-hidden="true" />
              {AD_TASK.done}
            </p>
          ) : !hasProducts ? (
            <AdTaskProductStep />
          ) : picked ? (
            <p className="text-[14px] text-slate">{AD_TASK.making(picked)}</p>
          ) : (
            <TutorialProductPicker prompt={AD_TASK.pick} products={products.slice(0, 3)} onPick={pick} />
          )}
        </div>
      )}
    </TutorialSpeaker>
  );
}
