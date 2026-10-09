"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { useTutorial } from "@/contexts/TutorialContext";
import { CAMPAIGN_TASK } from "@/lib/tutorial/tutorialScript";
import { sendFromTutorial } from "@/lib/tutorial/tutorialSend";
import { useProducts } from "@/hooks/products/useProducts";
import TypewriterLines from "./TypewriterLines";
import TutorialSpeaker from "./TutorialSpeaker";
import AdTaskProductStep from "./AdTaskProductStep";
import TutorialProductPicker from "./TutorialProductPicker";
import { useOpenPulledProducts } from "./useOpenPulledProducts";

/**
 * The campaign task, walked live in the thread: a product first (the same step
 * as the ad task), then the request goes into chat as the owner's message, and
 * Blot's own campaign flow takes it from there.
 *
 * ⚠️ MARGIN IS NOT ASKED FOR HERE. The campaign flow asks for what it needs
 * (margin, price, a street address for a local business) for the one product
 * the campaign is about, at the moment it matters. The old tutorial asked for a
 * margin on every product up front, and both real accounts stalled there.
 */
export default function TutorialCampaignTask({ animate }) {
  const { signals, tasksDone } = useTutorial();
  const { products, refetch } = useProducts();
  const [typed, setTyped] = useState(!animate);
  const [picked, setPicked] = useState(null);
  const hasProducts = Boolean(signals?.hasProducts) || products.length > 0;
  useOpenPulledProducts({ hasProducts, fresh: animate });

  useEffect(() => {
    if (signals?.hasProducts && products.length === 0) refetch();
  }, [signals?.hasProducts, products.length, refetch]);

  const pick = (product) => {
    setPicked(product.title);
    sendFromTutorial(`Build a campaign for @${product.title}`, { products: [product.dbId], assets: [] }, "campaign");
  };

  let body;
  if (tasksDone?.campaign) {
    body = (
      <p className="flex items-center gap-2 text-[13px] text-slate">
        <CheckCircleIcon className="h-4 w-4 text-plum" aria-hidden="true" />
        {CAMPAIGN_TASK.done}
      </p>
    );
  } else if (!hasProducts) body = <AdTaskProductStep />;
  else if (picked) body = <p className="text-[14px] text-slate">{CAMPAIGN_TASK.building(picked)}</p>;
  else body = <TutorialProductPicker prompt={CAMPAIGN_TASK.pick} products={products.slice(0, 3)} onPick={pick} />;

  return (
    <TutorialSpeaker>
      <div className="flex flex-col gap-1.5 text-[15px] leading-relaxed text-ink">
        <TypewriterLines lines={[CAMPAIGN_TASK.intro]} animate={animate} onDone={() => setTyped(true)} />
      </div>
      {typed && <div className="mt-3">{body}</div>}
    </TutorialSpeaker>
  );
}
