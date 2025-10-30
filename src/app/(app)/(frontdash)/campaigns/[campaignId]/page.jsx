"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import ConfirmationModal from "@/components/ui/ConfirmationModal";
import {
  CalendarIcon,
  PencilIcon,
  TrashIcon,
  SparklesIcon,
  PaperAirplaneIcon,
  EllipsisVerticalIcon,
  CheckIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

export default function CampaignDetailPage() {
  const params = useParams();
  const router = useRouter();
  const supabase = createClient();

  const campaignId = params.campaignId;
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Menu and modal states
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const menuRef = useRef(null);
  const titleInputRef = useRef(null);

  // If creating a new campaign, show chat interface
  if (campaignId === "create") {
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {suggestedPrompts.map((item, index) => (
                <button
                  key={index}
                  onClick={() => handlePromptClick(item.prompt)}
                  className="p-4 text-left bg-white border border-gray-200 rounded-xl hover:border-blue-300 hover:shadow-md transition-all duration-200 group"
                >
                  <h3 className="font-medium text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-sm text-gray-600 line-clamp-2">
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
  }

  useEffect(() => {
    // Only fetch if we have a valid UUID (not "create")
    if (campaignId === "create") {
      setLoading(false);
      return;
    }

    const fetchCampaign = async () => {
      setLoading(true);

      try {
        // Get current user
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          console.error("User not authenticated:", authError);
          setLoading(false);
          return;
        }

        // Fetch campaign from Supabase
        const { data: campaignData, error: campaignError } = await supabase
          .from("campaigns")
          .select("*")
          .eq("id", campaignId)
          .eq("user_id", user.id) // Ensure user owns this campaign
          .single();

        if (campaignError) {
          console.error("Error fetching campaign:", campaignError);
          setLoading(false);
          return;
        }

        if (campaignData) {
          setCampaign(campaignData);
        }
      } catch (error) {
        console.error("Unexpected error fetching campaign:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchCampaign();
  }, [campaignId, supabase]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    };

    if (showMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [showMenu]);

  const handleRenameClick = () => {
    setEditedTitle(campaign?.title || "");
    setShowMenu(false);
    setIsEditingTitle(true);
  };

  // Focus input when editing starts
  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  const handleTitleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveTitle();
    } else if (e.key === "Escape") {
      handleCancelEdit();
    }
  };

  const handleSaveTitle = async () => {
    if (!editedTitle.trim() || isRenaming) return;

    setIsRenaming(true);

    try {
      const { error } = await supabase
        .from("campaigns")
        .update({ title: editedTitle.trim() })
        .eq("id", campaignId);

      if (error) {
        console.error("Error renaming campaign:", error);
        alert("Failed to rename campaign. Please try again.");
        setIsRenaming(false);
        return;
      }

      // Update local state
      setCampaign((prev) => ({ ...prev, title: editedTitle.trim() }));
      setIsEditingTitle(false);
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
    } finally {
      setIsRenaming(false);
    }
  };

  const handleCancelEdit = () => {
    setIsEditingTitle(false);
    setEditedTitle("");
  };

  const handleDeleteClick = () => {
    setShowMenu(false);
    setShowDeleteModal(true);
  };

  const handleDeleteConfirm = async () => {
    if (isDeleting) return;

    setIsDeleting(true);

    try {
      // Delete campaign (messages will be cascade deleted due to ON DELETE CASCADE)
      const { error } = await supabase
        .from("campaigns")
        .delete()
        .eq("id", campaignId);

      if (error) {
        console.error("Error deleting campaign:", error);
        alert("Failed to delete campaign. Please try again.");
        return;
      }

      // Navigate back to campaigns list or home
      router.push("/campaigns/create");
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <svg
            className="animate-spin h-10 w-10 text-blue-600 mx-auto mb-4"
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
          <p className="text-gray-600">Loading campaign...</p>
        </div>
      </div>
    );
  }

  // Campaign not found
  if (!campaign) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">🔍</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Campaign Not Found
          </h2>
          <p className="text-gray-600 mb-6">
            This campaign doesn&apos;t exist or you don&apos;t have access to
            it.
          </p>
          <button
            onClick={() => router.push("/campaigns")}
            className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Back to Campaigns
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Campaign Header */}
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="flex-1">
          {isEditingTitle ? (
            <div className="flex items-center gap-2">
              <input
                ref={titleInputRef}
                type="text"
                value={editedTitle}
                onChange={(e) => setEditedTitle(e.target.value)}
                onKeyDown={handleTitleKeyDown}
                className="flex-1 text-3xl font-bold text-gray-900 border-b-2 border-blue-500 focus:outline-none bg-transparent"
                disabled={isRenaming}
                placeholder="Enter campaign name"
              />
              <button
                onClick={handleSaveTitle}
                disabled={!editedTitle.trim() || isRenaming}
                className="px-3 py-1 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isRenaming ? "Saving..." : "Save"}
              </button>
              <button
                onClick={handleCancelEdit}
                disabled={isRenaming}
                className="px-3 py-1 border border-gray-300 text-gray-700 text-sm rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <h1 className="text-3xl font-bold text-gray-900">{campaign.title}</h1>
          )}
        </div>
        
        {/* Three-dot menu */}
        {!isEditingTitle && (
          <div className="relative" ref={menuRef}>
          <button
            onClick={() => setShowMenu(!showMenu)}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            title="More options"
          >
            <EllipsisVerticalIcon className="w-6 h-6 text-gray-600" />
          </button>

          {/* Dropdown menu */}
          {showMenu && (
            <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10">
              <button
                onClick={handleRenameClick}
                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
              >
                <PencilIcon className="w-4 h-4" />
                Rename Campaign
              </button>
              <button
                onClick={handleDeleteClick}
                className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
              >
                <TrashIcon className="w-4 h-4" />
                Delete Campaign
              </button>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Campaign"
        message="Are you sure you want to delete this campaign?"
        warningMessage="This action cannot be undone. All messages and data associated with this campaign will be permanently deleted."
        confirmText="Delete"
        confirmColor="red"
        isLoading={isDeleting}
      />

      {/* Details & Actions Combined */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* Campaign Info */}
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-4">
            Campaign Details
          </h2>

          <div className="space-y-4">
            {/* Show creation date for new campaigns */}
            {!campaign.startDate &&
              !campaign.endDate &&
              campaign.created_at && (
                <div className="pt-2 border-t border-gray-100">
                  <div className="text-xs text-gray-500 mb-1">Created</div>
                  <p className="text-sm text-gray-700">
                    {new Date(campaign.created_at).toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Helper functions for status styling
function getStatusColor(status) {
  const colors = {
    active: "bg-green-100 text-green-800",
    paused: "bg-yellow-100 text-yellow-800",
    draft: "bg-gray-100 text-gray-800",
    completed: "bg-blue-100 text-blue-800",
  };
  return colors[status] || "bg-gray-100 text-gray-800";
}

function getStatusIcon(status) {
  // You can add icons here if needed
  return null;
}
