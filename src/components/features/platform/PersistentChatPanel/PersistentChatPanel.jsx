"use client";

import { useEffect, useCallback, useState, useMemo, useRef } from "react";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useUser, useAssets, useBrandKit, useChat, useConversations, useIntegrations } from "@/hooks";
import { usePlan } from "@/hooks/usePlan";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { ChatInput } from "@/components/features/chat";
import IdleView from "@/components/features/home/IdleView";
import ActiveView from "@/components/features/home/ActiveView";
import HomeFooter from "@/components/features/home/HomeFooter";
import PlanBriefView from "@/components/features/home/PlanBriefView";
import HomeChatLibrary from "@/components/features/home/HomeChatLibrary";
import UsageCapModal from "@/components/features/home/UsageCapModal";
import { useHomeScroll } from "@/components/features/home/useHomeScroll";
import { extractImagesFromMessages } from "@/lib/utils/extractImagesFromMessages";

export default function PersistentChatPanel() {
  const params = useParams();
  const idSegments = params?.id;
  const conversationId = Array.isArray(idSegments) ? idSegments[0] ?? null : null;

  const messagesEndRef = useRef(null);
  const { userName } = useUser();
  const { assets, uploadFile } = useAssets();
  const { brandKit } = useBrandKit();
  const { integrations } = useIntegrations();
  const { activePanel, panelData } = useWorkspace();

  const {
    conversations, currentId, createConversation, navigateToConversation,
    selectConversation, deleteConversation, deleteAllConversations, resetConversation,
  } = useConversations(conversationId);

  const {
    messages, conversationData, isLoading, isFetchingConversation,
    streamingContent, streamingPromptForChoice, thinkingStep, thinkingContent,
    pipelineSteps, error, activePlanId, streamingPlanData,
    sendMessage, clearError, refetchMessages,
    intakeActive, intakeQuestions, intakeInitialAnswers, intakeCancelled,
    submitIntakeAnswers, reviseIntake, cancelIntake,
  } = useChat(currentId);

  const [showLibrary, setShowLibrary] = useState(false);
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [prefillText, setPrefillText] = useState(null);
  const [pendingMessage, setPendingMessage] = useState(null);
  const [usageCapModal, setUsageCapModal] = useState({ open: false, used: 0, cap: 0 });
  const [centerView, setCenterView] = useState("chat");
  const [homeResetKey, setHomeResetKey] = useState(0);
  const [optimisticProductImagesResolved, setOptimisticProductImagesResolved] = useState(false);

  const chatImages = useMemo(
    () => extractImagesFromMessages(displayMessages(), assets),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, pendingMessage, assets]
  );

  function displayMessages() {
    return pendingMessage && messages.length === 0
      ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
      : messages;
  }

  const resolvedPlanId = activePlanId || conversationData?.conversation?.metadata?.active_plan_id || null;
  const { plan, isLoading: isPlanLoading, error: planError, updatePlan, approvePlan, pushToMeta, mutate: mutatePlan } = usePlan(resolvedPlanId);

  const bp = conversationData?.conversation?.metadata?.business_profile;
  const hasProductImages = Array.isArray(bp?.productImages) && bp.productImages.length > 0;
  const hasAudienceTypeSelected = Boolean(bp?.audienceType);
  const hasProductImagesSelected = Boolean(bp?.hasNoImages || hasProductImages);
  const productImagesSelectionStatus = bp?.hasNoImages ? "no_images" : hasProductImages ? "has_images" : "pending";
  const hasBudgetAndObjective = (bp?.budgetCents ?? bp?.budgetAmount) > 0;

  useEffect(() => { setCenterView("chat"); }, [currentId]);
  useEffect(() => { setOptimisticProductImagesResolved(false); }, [currentId]);
  useEffect(() => {
    if (productImagesSelectionStatus === "has_images") setOptimisticProductImagesResolved(false);
  }, [productImagesSelectionStatus]);

  const handleNewChat = useCallback(() => {
    setPendingMessage(null);
    setPrefillText(null);
    setShowLibrary(false);
    setCenterView("chat");
    resetConversation();
    setHomeResetKey((k) => k + 1);
  }, [resetConversation]);

  const handleSend = useCallback(
    async (content, mentions, model, _ar, _layoutId, imageUrls = [], _agentType = null, _suggestion = null, extraMetadata = null, contextImageUrl = null) => {
      if (!currentId) setPendingMessage(content);
      if (imageUrls?.length > 0) setOptimisticProductImagesResolved(true);
      try {
        let convId = currentId;
        if (!convId) {
          const newConv = await createConversation({ navigate: false });
          if (!newConv) { setPendingMessage(null); return; }
          convId = newConv.id;
          navigateToConversation(convId);
        }
        setPendingMessage(null);
        const pageContext = activePanel ? { panel: activePanel, ...panelData } : undefined;
        const extraBody = { ...(contextImageUrl ? { contextImageUrl } : {}), ...(pageContext ? { pageContext } : {}) };
        if (convId) await sendMessage(content, mentions, convId, model, _ar, _layoutId, imageUrls, null, extraMetadata, Object.keys(extraBody).length ? extraBody : undefined);
      } catch (err) {
        if (err?.type === "daily_limit_reached") {
          setUsageCapModal({ open: true, used: err.used || 0, cap: err.cap || 0 });
        }
      } finally {
        setPendingMessage(null);
      }
    },
    [currentId, createConversation, navigateToConversation, sendMessage, activePanel, panelData]
  );

  const handleRejectWithFollowUp = useCallback((message = "No thanks, I'll pass on this.") => {
    if (currentId) handleSend(message, {}, null, null, null, []);
  }, [currentId, handleSend]);

  const handleSelectConversation = useCallback((id) => {
    selectConversation(id);
    setShowLibrary(false);
  }, [selectConversation]);

  const handleSendQuickReply = useCallback(
    (text, extraMeta) => handleSend(text, {}, null, null, null, [], null, null, extraMeta),
    [handleSend]
  );

  const handleConfirmProductSelection = useCallback(
    (selectedUrls) => handleSend("Continue with selected images", {}, null, null, null, selectedUrls),
    [handleSend]
  );

  const hasActiveConversation = !!pendingMessage || !!currentId;
  const msgs = displayMessages();
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

  useHomeScroll({ displayMessages: msgs, streamingContent, thinkingContent, isLoading, isFetchingConversation, messages, messagesEndRef });

  const footerProps = {
    conversations,
    showBrandKit,
    brandKit,
    assets,
    onUploadFile: uploadFile,
    onToggleLibrary: () => setShowLibrary(true),
    onToggleBrandKit: () => setShowBrandKit((v) => !v),
    onCloseBrandKit: () => setShowBrandKit(false),
  };

  const handleViewPlan = useCallback(() => setCenterView("plan"), []);

  return (
    <div className="h-full flex flex-col bg-paper rounded-2xl overflow-hidden relative">
      <AnimatePresence mode="wait" initial={false}>
        {!hasActiveConversation ? (
          <IdleView
            key={`idle-${homeResetKey}`}
            userName={userName}
            prefillText={prefillText}
            onPrefillConsumed={() => setPrefillText(null)}
            assets={assets}
            integrations={integrations}
            disabled={isLoading}
            onSubmit={handleSend}
            onUploadFile={uploadFile}
            onSelectPrompt={(text) => setPrefillText(text)}
            showSuggestivePrompts={!plan}
            compact={!!plan}
            chatImages={chatImages}
            {...footerProps}
          />
        ) : hasActiveConversation && centerView === "plan" ? (
          plan ? (
            <PlanBriefView
              key={`plan-brief-${homeResetKey}`}
              plan={plan}
              assets={assets}
              onBackToChat={() => setCenterView("chat")}
              onApprove={approvePlan}
              onPush={pushToMeta}
              onUpdate={updatePlan}
            />
          ) : isPlanLoading ? (
            <motion.div key="plan-loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex-1 flex items-center justify-center">
              <div className="text-center space-y-3">
                <div className="w-6 h-6 border-2 border-sky border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-sm text-slate">Loading your campaign plan...</p>
              </div>
            </motion.div>
          ) : (
            <motion.div key="plan-error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex-1 flex items-center justify-center">
              <div className="text-center space-y-3">
                <p className="text-sm text-apricot font-medium">Failed to load campaign plan</p>
                <p className="text-xs text-slate">{planError?.message || "Plan not found"}</p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button type="button" onClick={() => mutatePlan?.()} className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky text-paper hover:bg-sky/90 transition-colors">Try again</button>
                  <button type="button" onClick={() => setCenterView("chat")} className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate/20 text-ink hover:bg-slate/5 transition-colors">Back to chat</button>
                </div>
              </div>
            </motion.div>
          )
        ) : (
          <div key={`active-${homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <ActiveView
                messages={msgs}
                isLoading={showLoading}
                streamingContent={streamingContent}
                streamingPromptForChoice={streamingPromptForChoice}
                thinkingStep={effectiveThinkingStep}
                thinkingContent={thinkingContent}
                pipelineSteps={pipelineSteps}
                conversationId={currentId}
                messagesEndRef={messagesEndRef}
                onRefetchMessages={refetchMessages}
                onRejectWithFollowUp={handleRejectWithFollowUp}
                onSendMessage={handleSendQuickReply}
                onProductSelectionConfirm={handleConfirmProductSelection}
                hasAudienceTypeSelected={hasAudienceTypeSelected}
                hasProductImagesSelected={hasProductImagesSelected}
                productImagesSelectionStatus={productImagesSelectionStatus}
                optimisticProductImagesResolved={optimisticProductImagesResolved}
                hasBudgetAndObjective={hasBudgetAndObjective}
                onViewPlan={handleViewPlan}
                streamingPlanData={streamingPlanData}
                intakeActive={intakeActive}
                intakeInitialAnswers={intakeInitialAnswers}
                intakeQuestions={intakeQuestions}
                intakeCancelled={intakeCancelled}
                onSubmitIntake={submitIntakeAnswers}
                onReviseIntake={reviseIntake}
                onCancelIntake={cancelIntake}
                onUploadFile={uploadFile}
              />
            </div>

            <div className="relative flex-shrink-0">
              <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
              <div className={`bg-paper px-6 pt-2${activePanel ? " pr-20" : ""}`}>
                {error && (
                  <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
                    <p>{error}</p>
                    <button type="button" onClick={clearError} className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors" aria-label="Dismiss error">
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className="max-w-2xl mx-auto">
                  <ChatInput
                    onSubmit={handleSend}
                    assets={assets}
                    integrations={integrations}
                    disabled={isLoading || intakeActive}
                    isLoading={isLoading}
                    onUploadFile={uploadFile}
                    compact={!!plan}
                    prefillText={prefillText}
                    onPrefillConsumed={() => setPrefillText(null)}
                    intakeActive={intakeActive}
                    chatImages={chatImages}
                  />
                  <HomeFooter
                    hasActiveConversation
                    showSuggestivePrompts={false}
                    {...footerProps}
                    onNewChat={handleNewChat}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      <HomeChatLibrary
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        conversations={conversations}
        activeConversationId={currentId}
        onSelect={handleSelectConversation}
        onDelete={deleteConversation}
        onDeleteAll={deleteAllConversations}
      />
      <UsageCapModal
        isOpen={usageCapModal.open}
        onClose={() => setUsageCapModal({ open: false, used: 0, cap: 0 })}
        used={usageCapModal.used}
        cap={usageCapModal.cap}
      />
    </div>
  );
}
