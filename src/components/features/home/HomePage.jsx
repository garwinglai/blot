"use client";

import { ImageWorkspaceProvider } from "@/contexts/ImageWorkspaceContext";
import HomePageLayout from "./HomePageLayout";
import HomeChatLibrary from "./HomeChatLibrary";
import UsageCapModal from "./UsageCapModal";
import useHomePage from "./useHomePage";

export default function HomePage({ conversationId = null }) {
  const {
    showLibrary,
    setShowLibrary,
    handleSelectConversation,
    deleteConversation,
    conversations,
    usageCapModal,
    closeUsageCapModal,
    ...layoutProps
  } = useHomePage(conversationId);

  return (
    <ImageWorkspaceProvider>
      <HomePageLayout {...layoutProps} />
      <HomeChatLibrary
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        conversations={conversations}
        onSelect={handleSelectConversation}
        onDelete={deleteConversation}
      />
      <UsageCapModal
        isOpen={usageCapModal.open}
        onClose={closeUsageCapModal}
        used={usageCapModal.used}
        cap={usageCapModal.cap}
      />
    </ImageWorkspaceProvider>
  );
}
