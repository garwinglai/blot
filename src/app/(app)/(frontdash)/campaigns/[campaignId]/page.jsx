"use client";

import { useParams } from "next/navigation";
import { useCampaignDetail } from "@/hooks/useCampaignDetail";
import ConfirmationModal from "@/components/ui/ConfirmationModal";
import CampaignDetailLoading from "@/components/campaigns/CampaignDetailLoading";
import CampaignNotFound from "@/components/campaigns/CampaignNotFound";
import CampaignHeader from "@/components/campaigns/CampaignHeader";
import PostPreviewSection from "@/components/campaigns/PostPreviewSection";
import CampaignDetailsSection from "@/components/campaigns/CampaignDetailsSection";

export default function CampaignDetailPage() {
  const params = useParams();
  const campaignId = params.campaignId;

  const {
    campaign,
    loading,
    isGeneratingPost,
    showMenu,
    setShowMenu,
    showDeleteModal,
    setShowDeleteModal,
    isEditingTitle,
    editedTitle,
    setEditedTitle,
    isRenaming,
    isDeleting,
    menuRef,
    titleInputRef,
    handleRenameClick,
    handleTitleKeyDown,
    handleSaveTitle,
    handleCancelEdit,
    handleDeleteClick,
    handleDeleteConfirm,
  } = useCampaignDetail(campaignId);

  if (loading) {
    return <CampaignDetailLoading />;
  }

  if (!campaign) {
    return <CampaignNotFound />;
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full pt-20 sm:pt-24 lg:pt-28">
      <div className="max-w-3xl">
        <CampaignHeader
          campaign={campaign}
          isEditingTitle={isEditingTitle}
          editedTitle={editedTitle}
          setEditedTitle={setEditedTitle}
          isRenaming={isRenaming}
          titleInputRef={titleInputRef}
          handleTitleKeyDown={handleTitleKeyDown}
          handleSaveTitle={handleSaveTitle}
          handleCancelEdit={handleCancelEdit}
          showMenu={showMenu}
          setShowMenu={setShowMenu}
          menuRef={menuRef}
          handleRenameClick={handleRenameClick}
          handleDeleteClick={handleDeleteClick}
        />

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

        <PostPreviewSection
          isGeneratingPost={isGeneratingPost}
          campaign={campaign}
        />

        <CampaignDetailsSection
          campaign={campaign}
          isGeneratingPost={isGeneratingPost}
        />
      </div>
    </div>
  );
}
