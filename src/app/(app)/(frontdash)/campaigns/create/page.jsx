"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { SparklesIcon, PaperAirplaneIcon } from "@heroicons/react/24/outline";

const NewCampaignPage = () => {
  console.log("campaign create page");

  const router = useRouter();
  const supabase = createClient();

  const [inputValue, setInputValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const suggestedPrompts = [
    {
      title: "Instagram",
      prompt:
        "Create and run my Instagram for 3-weeks targeting Gen Z interested in fitness.",
    },
    {
      title: "Facebook Ads",
      prompt:
        "Create a Facebook ads campaign with a $100 budget to acquire more leads for a week.",
    },
    {
      title: "Ask Lumi",
      prompt: "What can you do?",
    },
  ];

  const handlePromptClick = (prompt) => {
    setInputValue(prompt);
  };

  const handleKeyDown = (e) => {
    // Submit on Shift + Enter
    if (e.key === "Enter" && e.shiftKey) {
      e.preventDefault(); // Prevent default new line behavior
      handleSubmit(e);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inputValue.trim() || isSubmitting) return;

    setIsSubmitting(true);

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
    <div className="h-full flex items-center justify-center p-6">
      <div className="w-full max-w-4xl">
        {/* Header */}
        <div className="text-center mb-8 animate-[fadeIn_0.6s_ease-in-out]">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full mb-4">
            <SparklesIcon className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            Ready to launch something great?
          </h1>
        </div>

        {/* Suggested Prompts */}
        <div className="mb-6 animate-[fadeIn_0.8s_ease-in-out]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {suggestedPrompts.map((item, index) => (
              <button
                key={index}
                onClick={() => handlePromptClick(item.prompt)}
                className="p-4 text-left bg-white border border-gray-200 rounded-xl hover:border-blue-300 hover:shadow-md transition-all duration-200 group"
              >
                <h3 className="font-medium text-sm text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">
                  {item.title}
                </h3>
                <p className="text-xs text-gray-600 line-clamp-2">
                  {item.prompt}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="animate-[fadeIn_1s_ease-in-out]"
        >
          <div className="flex flex-col items-end bg-white border-2 p-2 border-gray-200 rounded-2xl shadow-lg focus-within:border-blue-400 transition-colors">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Create, post, manage my campaigns ..."
              className="w-full p-2 resize-none focus:outline-none rounded-t-2xl"
              rows={4}
            />

            <button
              type="submit"
              disabled={!inputValue.trim() || isSubmitting}
              className="px-6 py-2.5 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-lg hover:from-blue-600 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 font-medium shadow-md hover:shadow-lg flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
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
                  Creating...
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <PaperAirplaneIcon className="w-6 h-6" />
                  <p className="text-sm italic">Shift + Enter</p>
                </div>
              )}
            </button>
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
        `}</style>
      </div>
    </div>
  );
};

export default NewCampaignPage;
