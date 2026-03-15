"use client";

import { useEffect, useCallback, useState, useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { usePlan } from "@/hooks/usePlan";
import { useBrandKit } from "@/hooks";
import { ChatInput } from "@/components/features/chat";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeFooter from "./HomeFooter";
import HomeTwoPanelLayout from "./HomeTwoPanelLayout";
import HomeAssetsPanel from "./HomeAssetsPanel";
import PlanBriefView from "./PlanBriefView";
import { useHomeScroll } from "./useHomeScroll";
import { CanvasEditor, CanvasEditorToolbar } from "./CanvasEditor";
import useCanvasEditor from "./CanvasEditor/useCanvasEditor";
import useCanvasExport from "./CanvasEditor/useCanvasExport";
import { extractImagesFromMessages } from "@/lib/utils/extractImagesFromMessages";

export default function HomePageLayout({
  messagesEndRef,
  clearError,
  displayMessages,
  streamingContent,
  streamingPromptForChoice,
  thinkingContent,
  thinkingStep,
  pipelineSteps,
  isLoading,
  isFetchingConversation,
  messages,
  hasActiveConversation,
  showLoading,
  effectiveThinkingStep,
  currentId,
  error,
  prefillText,
  setPrefillText,
  setPendingMessage,
  handleSend,
  handleNewChat,
  footerProps,
  userName,
  assets,
  integrations,
  refetchMessages,
  handleRejectWithFollowUp,
  conversationData,
  activePlanId,
  streamingPlanData,
  intakeActive,
  intakeQuestions,
  intakeInitialAnswers,
  intakeCancelled,
  submitIntakeAnswers,
  reviseIntake,
  cancelIntake,
}) {
  const { register } = useHomeNav();

  // Canvas editor state
  const canvas = useCanvasEditor();
  const canvasExport = useCanvasExport();
  const [isAssetsPanelCollapsed, setIsAssetsPanelCollapsed] = useState(true);
  const { brandKit } = useBrandKit();
  const brandFonts = Array.isArray(brandKit?.typography_styles)
    ? brandKit.typography_styles.map((t) => t.font_family).filter(Boolean)
    : [];

  const chatImages = useMemo(
    () => extractImagesFromMessages(displayMessages, assets),
    [displayMessages, assets]
  );

  // Plan state from conversation metadata or SSE stream
  const resolvedPlanId = activePlanId || conversationData?.conversation?.metadata?.active_plan_id || null;
  const { plan, isLoading: isPlanLoading, error: planError, updatePlan, approvePlan, pushToMeta, mutate: mutatePlan } = usePlan(resolvedPlanId);

  // Center view: 'chat' or 'plan'
  const [centerView, setCenterView] = useState("chat");
  // Reset to chat on conversation change
  useEffect(() => {
    setCenterView("chat");
  }, [currentId]);

  const bp = conversationData?.conversation?.metadata?.business_profile;
  const hasProductImages = Array.isArray(bp?.productImages) && bp.productImages.length > 0;
  const hasAudienceTypeSelected = Boolean(bp?.audienceType);
  const hasProductImagesSelected = Boolean(bp?.hasNoImages || hasProductImages);
  const productImagesSelectionStatus = bp?.hasNoImages ? "no_images" : hasProductImages ? "has_images" : "pending";
  const hasBudgetAndObjective = (bp?.budgetCents ?? bp?.budgetAmount) > 0;

  const [optimisticProductImagesResolved, setOptimisticProductImagesResolved] = useState(false);

  useEffect(() => {
    setOptimisticProductImagesResolved(false);
  }, [currentId]);

  useEffect(() => {
    if (productImagesSelectionStatus === "has_images") setOptimisticProductImagesResolved(false);
  }, [productImagesSelectionStatus]);

  const wrappedHandleSend = useCallback(
    async (content, mentions, model, ar, layoutId, imageUrls = [], _agentType = null, _suggestion = null, extraMetadata = null) => {
      if (imageUrls?.length > 0) setOptimisticProductImagesResolved(true);
      await handleSend(content, mentions, model, ar, layoutId, imageUrls, null, extraMetadata);
    },
    [handleSend]
  );

  const handleSendQuickReply = useCallback(
    (text, extraMeta) => wrappedHandleSend(text, {}, null, null, null, [], null, null, extraMeta),
    [wrappedHandleSend]
  );

  const handleConfirmProductSelection = useCallback(
    (selectedUrls) => wrappedHandleSend("Continue with selected images", {}, null, null, null, selectedUrls),
    [wrappedHandleSend]
  );

  useHomeScroll({
    displayMessages,
    streamingContent,
    thinkingContent,
    isLoading,
    isFetchingConversation,
    messages,
    messagesEndRef,
  });

  const [homeResetKey, setHomeResetKey] = useState(0);

  useEffect(() => {
    const wrapped = () => {
      clearError?.();
      setCenterView("chat");
      canvas.close();
      canvas.clearCanvas();
      handleNewChat();
      setHomeResetKey((k) => k + 1);
    };
    const unregister = register?.(wrapped);
    return () => unregister?.();
  }, [register, handleNewChat, clearError, canvas.close, canvas.clearCanvas]);

  const handleViewPlan = useCallback(() => setCenterView("plan"), []);

  return (
    <div className="h-[calc(100vh-3rem)] flex flex-col bg-paper overflow-hidden relative">
      <HomeTwoPanelLayout
        leftPanel={
          <HomeAssetsPanel
            isCollapsed={isAssetsPanelCollapsed}
            onToggleCollapse={() => setIsAssetsPanelCollapsed((v) => !v)}
          />
        }
        middleToolbar={
          <CanvasEditorToolbar
            isOpen={canvas.isOpen}
            onToggle={canvas.toggle}
            toolMode={canvas.toolMode}
            onSetToolMode={canvas.setToolMode}
            hasSelection={!!canvas.selectedLayerId}
            onDelete={() => canvas.removeLayer(canvas.selectedLayerId)}
            onExport={(withBg) => canvasExport.downloadImage(canvas.title, withBg)}
            onSave={(withBg) => canvasExport.saveToAssets(canvas.title, footerProps.onUploadFile, withBg)}
          />
        }
        rightPanel={
            <div className="flex flex-row flex-1 min-h-0 overflow-hidden">
              <AnimatePresence initial={false}>
                {canvas.isOpen && (
                  <motion.div
                    key="canvas-pane"
                    initial={{ flex: 0, opacity: 0 }}
                    animate={{ flex: 0.6, opacity: 1 }}
                    exit={{ flex: 0, opacity: 0 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                    className="flex flex-col min-h-0 overflow-hidden min-w-0"
                  >
                    <CanvasEditor
                      stageRef={canvasExport.stageRef}
                      layers={canvas.layers}
                      canvasSize={canvas.canvasSize}
                      selectedLayerId={canvas.selectedLayerId}
                      selectedLayer={canvas.selectedLayer}
                      toolMode={canvas.toolMode}
                      title={canvas.title}
                      onTitleChange={canvas.setTitle}
                      onSetCanvasSize={(w, h) => canvas.setCanvasSize({ width: w, height: h })}
                      onSelectLayer={canvas.selectLayer}
                      onTransformLayer={(id, t) => canvas.updateTransform(id, t)}
                      onTextChange={(id, text) => canvas.updateTextContent(id, text)}
                      onAddText={(x, y) => canvas.addTextLayer(x, y)}
                      onDropImage={(url, name, x, y) => canvas.addImageLayer(url, name, x, y)}
                      onStyleChange={(id, partial) => canvas.updateTextStyle(id, partial)}
                      onDeleteLayer={canvas.removeLayer}
                      brandFonts={brandFonts}
                      canvasRegionRef={canvasExport.canvasRegionRef}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="flex flex-col flex-1 min-h-0 overflow-hidden" style={canvas.isOpen ? { flex: 0.4 } : undefined}>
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
                    onSubmit={wrappedHandleSend}
                    onUploadFile={footerProps.onUploadFile}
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
                    <motion.div
                      key="plan-loading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex-1 flex items-center justify-center"
                    >
                      <div className="text-center space-y-3">
                        <div className="w-6 h-6 border-2 border-sky border-t-transparent rounded-full animate-spin mx-auto" />
                        <p className="text-sm text-slate">Loading your campaign plan…</p>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="plan-error"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex-1 flex items-center justify-center"
                    >
                      <div className="text-center space-y-3">
                        <p className="text-sm text-apricot font-medium">Failed to load campaign plan</p>
                        <p className="text-xs text-slate">{planError?.message || "Plan not found"}</p>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => mutatePlan?.()}
                            className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky text-paper hover:bg-sky/90 transition-colors"
                          >
                            Try again
                          </button>
                          <button
                            type="button"
                            onClick={() => setCenterView("chat")}
                            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate/20 text-ink hover:bg-slate/5 transition-colors"
                          >
                            Back to chat
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )
                ) : (
                  <div key={`active-${homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                      <ActiveView
                        messages={displayMessages}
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
                        onUploadFile={footerProps.onUploadFile}
                      />
                    </div>

                    <div className="relative flex-shrink-0">
                      <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
                      <div className="bg-paper px-6 pt-2">
                        {error && (
                          <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
                            <p>{error}</p>
                            <button
                              type="button"
                              onClick={clearError}
                              className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors"
                              aria-label="Dismiss error"
                            >
                              <XMarkIcon className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                        <div className="max-w-2xl mx-auto">
                          <ChatInput
                            onSubmit={wrappedHandleSend}
                            assets={assets}
                            integrations={integrations}
                            disabled={isLoading || intakeActive}
                            isLoading={isLoading}
                            onUploadFile={footerProps.onUploadFile}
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
              </div>
            </div>
        }
      />
    </div>
  );
}
