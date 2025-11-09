import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

async function generateCampaignTitle(userMessage) {
  try {
    const response = await fetch("/api/campaigns/generate-title", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: userMessage }),
    });

    const data = await response.json();

    if (response.ok && data.title) {
      return data.title;
    }

    // Fallback to truncated message if AI generation fails
    return userMessage.substring(0, 100);
  } catch (error) {
    console.error("Error generating title:", error);
    return userMessage.substring(0, 100);
  }
}

export function useCreateCampaign() {
  const router = useRouter();
  const supabase = createClient();

  const [inputValue, setInputValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  const handleKeyDown = (e) => {
    // Submit on Enter (allow Shift + Enter for new lines)
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault(); // Prevent default new line behavior
      handleSubmit(e);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inputValue.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setIsAnimating(true);

    // Wait for animation to complete before creating campaign
    await new Promise((resolve) => setTimeout(resolve, 500));

    try {
      // Get current user
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        console.error("User not authenticated:", authError);
        alert("Please sign in to create a campaign");
        return;
      }

      // Generate AI title
      const generatedTitle = await generateCampaignTitle(inputValue);

      // Create new campaign in Supabase
      const { data: newCampaign, error: campaignError } = await supabase
        .from("campaigns")
        .insert({
          user_id: user.id,
          title: generatedTitle,
        })
        .select()
        .single();

      if (campaignError) {
        console.error("Error creating campaign:", campaignError);
        alert("Failed to create campaign. Please try again.");
        return;
      }

      console.log("Campaign created:", newCampaign.id);

      // Save the initial message to the messages table
      const { error: messageError } = await supabase.from("messages").insert({
        campaign_id: newCampaign.id,
        role: "user",
        content: inputValue,
      });

      if (messageError) {
        console.error("Error saving initial message:", messageError);
        // Don't block navigation if message save fails
        // The campaign is already created
      }

      // Navigate to the new campaign page
      router.push(`/campaigns/${newCampaign.id}`);
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    inputValue,
    setInputValue,
    isSubmitting,
    isAnimating,
    handleKeyDown,
    handleSubmit,
  };
}
