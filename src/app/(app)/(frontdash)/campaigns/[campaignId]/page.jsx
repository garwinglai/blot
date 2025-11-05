"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import ConfirmationModal from "@/components/ui/ConfirmationModal";
import {
  PencilIcon,
  TrashIcon,
  EllipsisVerticalIcon,
} from "@heroicons/react/24/outline";

export default function CampaignDetailPage() {
  console.log("campaing id page");

  const params = useParams();
  const router = useRouter();
  const supabase = createClient();

  const campaignId = params.campaignId;
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);

  // Menu and modal states
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const menuRef = useRef(null);
  const titleInputRef = useRef(null);

  useEffect(() => {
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

        if (!campaignData) router.push("campaigns/create");
        setCampaign(campaignData);
      } catch (error) {
        console.error("Unexpected error fetching campaign:", error);
        router.push("campaigns/create");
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

  // Focus input when editing starts
  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  const handleRenameClick = () => {
    setEditedTitle(campaign?.title || "");
    setShowMenu(false);
    setIsEditingTitle(true);
  };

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
      // Get current user
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        alert("Authentication error. Please try again.");
        setIsDeleting(false);
        return;
      }

      // Delete campaign (messages will be cascade deleted due to ON DELETE CASCADE)
      const { error } = await supabase
        .from("campaigns")
        .delete()
        .eq("id", campaignId)
        .eq("user_id", user.id); // Include user_id to ensure real-time triggers properly

      if (error) {
        console.error("Error deleting campaign:", error);
        alert("Failed to delete campaign. Please try again.");
        setIsDeleting(false);
        return;
      }

      // Navigate back to campaigns list or home
      router.push("/campaigns/create");
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
      setIsDeleting(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <svg
            className="animate-spin h-10 w-10 text-primary mx-auto mb-4"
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
          <p className="text-neutral-dark">Loading campaign...</p>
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
          <h2 className="text-2xl font-bold text-bg-dark mb-2">
            Campaign Not Found
          </h2>
          <p className="text-neutral-dark mb-6">
            This campaign doesn&apos;t exist or you don&apos;t have access to
            it.
          </p>
          <button
            onClick={() => router.push("/campaigns")}
            className="px-6 py-2.5 bg-primary text-white rounded-2xl hover:bg-primary-light hover:shadow-lg transition-all shadow-md"
          >
            Back to Campaigns
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      {/* Campaign Header */}
      <div className="mb-16 flex items-start justify-between gap-6">
        <div className="flex-1">
          {isEditingTitle ? (
            <div className="flex flex-col gap-4">
              <input
                ref={titleInputRef}
                type="text"
                value={editedTitle}
                onChange={(e) => setEditedTitle(e.target.value)}
                onKeyDown={handleTitleKeyDown}
                className="text-3xl font-light text-bg-dark border-b border-neutral-dark/20 focus:outline-none focus:border-bg-dark bg-transparent pb-2 transition-colors duration-300"
                disabled={isRenaming}
                placeholder="Enter campaign name"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveTitle}
                  disabled={!editedTitle.trim() || isRenaming}
                  className="px-5 py-2 bg-bg-dark text-white text-sm rounded-full hover:bg-bg-dark/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-300"
                >
                  {isRenaming ? "Saving..." : "Save"}
                </button>
                <button
                  onClick={handleCancelEdit}
                  disabled={isRenaming}
                  className="px-5 py-2 text-neutral-dark text-sm hover:text-bg-dark transition-colors duration-300 disabled:opacity-40"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <h1 className="text-3xl font-light text-bg-dark tracking-tight">
              {campaign.title}
            </h1>
          )}
        </div>

        {/* Three-dot menu */}
        {!isEditingTitle && (
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setShowMenu(!showMenu)}
              className="p-2 hover:bg-bg-dark/5 rounded-full transition-all duration-300"
              title="More options"
            >
              <EllipsisVerticalIcon className="w-5 h-5 text-neutral-dark/60" />
            </button>

            {/* Dropdown menu */}
            {showMenu && (
              <div className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-lg py-1 z-10 border border-neutral-dark/10">
                <button
                  onClick={handleRenameClick}
                  className="w-full px-4 py-2.5 text-left text-sm text-bg-dark hover:bg-bg-dark/5 flex items-center gap-3 transition-colors duration-300"
                >
                  <PencilIcon className="w-4 h-4" />
                  <span>Rename</span>
                </button>
                <button
                  onClick={handleDeleteClick}
                  className="w-full px-4 py-2.5 text-left text-sm text-brand-red hover:bg-red-50/50 flex items-center gap-3 transition-colors duration-300"
                >
                  <TrashIcon className="w-4 h-4" />
                  <span>Delete</span>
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

      {/* Campaign Details */}
      <div className="space-y-12">
        {/* Show creation date for new campaigns */}
        {!campaign.startDate &&
          !campaign.endDate &&
          campaign.created_at && (
            <div className="pb-8 border-b border-neutral-dark/10">
              <div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest mb-3">Created</div>
              <p className="text-base text-bg-dark font-light">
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

        {/* Placeholder for future data */}
        <div className="py-12">
          <p className="text-sm text-neutral-dark/60 font-light leading-relaxed">
            Ask Lumi to help you build out your campaign details →
          </p>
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
