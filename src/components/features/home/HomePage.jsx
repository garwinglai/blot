"use client";

import { AgentProvider } from "@/contexts/AgentContext";
import HomePageLayout from "./HomePageLayout";
import HomeChatLibrary from "./HomeChatLibrary";
import useHomePage from "./useHomePage";

export default function HomePage({ conversationId = null }) {
  const {
    showLibrary,
    setShowLibrary,
    handleSelectConversation,
    deleteConversation,
    deleteAllConversations,
    conversations,
    ...layoutProps
  } = useHomePage(conversationId);

  return (
    <AgentProvider>
      <HomePageLayout {...layoutProps} />
      <HomeChatLibrary
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        conversations={conversations}
        activeConversationId={layoutProps.currentId}
        onSelect={handleSelectConversation}
        onDelete={deleteConversation}
        onDeleteAll={deleteAllConversations}
      />
    </AgentProvider>
  );
}
