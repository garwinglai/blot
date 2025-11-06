"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { SparklesIcon, ArrowUpIcon } from "@heroicons/react/24/outline";

const NewCampaignPage = () => {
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

      // Create new campaign in Supabase
      const { data: newCampaign, error: campaignError } = await supabase
        .from("campaigns")
        .insert({
          user_id: user.id,
          title: inputValue.substring(0, 100), // Use first 100 chars as title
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
      // This will cause a client-side navigation and the page will re-render
      // with the actual campaign ID instead of "create"
      router.push(`/campaigns/${newCampaign.id}`);
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <div className="h-full flex items-center justify-center">
      <div className="w-full max-w-3xl">
        {/* Header */}
        <div className="text-center mb-16 animate-[fadeIn_0.6s_ease-in-out]">
          {/* Organic hand-drawn style circle */}
          <div
            className="w-14 h-14 bg-primary mx-auto mb-8 flex items-center justify-center relative"
            style={{ borderRadius: "45% 55% 48% 52% / 55% 45% 52% 48%" }}
          >
            <SparklesIcon className="w-7 h-7 text-white" />
            {/* Playful accent dots */}
            <div
              className="absolute -top-1 -right-1 w-2 h-2 bg-accent"
              style={{ borderRadius: "50% 50% 45% 55% / 45% 55% 50% 50%" }}
            ></div>
            <div
              className="absolute -bottom-1 -left-1 w-1.5 h-1.5 bg-accent-dark"
              style={{ borderRadius: "55% 45% 50% 50% / 50% 50% 55% 45%" }}
            ></div>
          </div>
          <h1 className="text-3xl font-light text-bg-dark tracking-tight mb-3">
            Ready to launch something great?
          </h1>
          <p className="text-sm text-neutral-dark/60 font-light">
            Start by describing your campaign, detailing a goal, or just asking
            Lumi anything.
          </p>
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className={`animate-[fadeIn_1s_ease-in-out] ${
            isAnimating ? "animate-[fadeOut_0.5s_ease-in-out_forwards]" : ""
          }`}
        >
          <div className="relative bg-white/60 border border-neutral-dark/10 rounded-3xl focus-within:bg-white transition-colors duration-300 p-4">
            <div className="flex items-end gap-3">
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                onInput={(e) => {
                  e.target.style.height = "auto";
                  e.target.style.height = e.target.scrollHeight + "px";
                }}
                placeholder="Describe your campaign..."
                className="flex-1 p-0 resize-none focus:outline-none bg-transparent text-bg-dark placeholder:text-neutral-dark/50 font-light leading-relaxed overflow-hidden max-h-32"
                rows={1}
              />
              <button
                type="submit"
                disabled={!inputValue.trim() || isSubmitting}
                className="flex-shrink-0 w-8 h-8 bg-primary text-white rounded-full hover:bg-primary-light disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-300 flex items-center justify-center"
              >
                {isSubmitting ? (
                  <svg
                    className="animate-spin h-4 w-4 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                ) : (
                  <ArrowUpIcon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </form>

        <style jsx>{`
          @keyframes fadeIn {
            from {
              opacity: 0;
              transform: translateY(20px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
          @keyframes fadeOut {
            from {
              opacity: 1;
            }
            to {
              opacity: 0;
            }
          }
        `}</style>
      </div>
    </div>
  );
};

export default NewCampaignPage;
