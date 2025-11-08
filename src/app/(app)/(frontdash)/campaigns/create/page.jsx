"use client";

import { useState } from "react";
import { useCreateCampaign } from "@/hooks/useCreateCampaign";
import { getGreeting } from "@/utils/greetings";
import CreateCampaignHeader from "@/components/campaigns/CreateCampaignHeader";
import CreateCampaignInput from "@/components/campaigns/CreateCampaignInput";

export default function NewCampaignPage() {
  const [greeting] = useState(getGreeting());
  const {
    inputValue,
    setInputValue,
    isSubmitting,
    isAnimating,
    handleKeyDown,
    handleSubmit,
  } = useCreateCampaign();

  return (
    <div className="h-full flex items-center justify-center">
      <div className="w-full max-w-3xl mx-auto">
        <CreateCampaignHeader greeting={greeting} isAnimating={isAnimating} />
        <CreateCampaignInput
          inputValue={inputValue}
          setInputValue={setInputValue}
          isSubmitting={isSubmitting}
          isAnimating={isAnimating}
          handleKeyDown={handleKeyDown}
          handleSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}
