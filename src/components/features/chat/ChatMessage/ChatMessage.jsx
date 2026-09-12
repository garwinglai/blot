"use client";

import { memo, useState } from "react";
import { motion } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { ChevronRightIcon as ChevronRightSolid } from "@heroicons/react/24/solid";
import ThinkingIndicator from "./ThinkingIndicator";
import { parseContent } from "./parseContent";
import { ApprovalCard } from "../ApprovalCard";
import PlanEditApprovalCard from "../PlanEditApprovalCard";
import CampaignActionApprovalCard from "../CampaignActionApprovalCard";
import MultiActionApprovalCard from "../MultiActionApprovalCard";
import AdRegenerationApprovalCard from "../AdRegenerationApprovalCard";
import AssetUploadPromptCard from "../AssetUploadPromptCard";
import { buildPlanEditPayload } from "@/lib/ads/business/applyPlanEdit";
import { mutate as globalMutate } from "swr";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";

import BudgetConfirmChoice from "../BudgetConfirmChoice";
import BusinessAddressChoice from "../BusinessAddressChoice";
import PixelEventMapCard from "../PixelEventMapCard";

import { ProductSelectionChoice } from "../ProductSelectionChoice";
import ToolErrorCard, { getPanelLink } from "../ApprovalCard/ToolErrorCard";
import AgentLabel from "./AgentLabel";
import { CampaignSelectionChoice } from "../CampaignSelectionChoice";
import AdAccountSelectionChoice from "../AdAccountSelectionChoice";
import { SeeCampaignCard } from "../SeeCampaignCard";
import { ReportLinkCard } from "../ReportLinkCard";
import NewCampaignSuggestion from "./NewCampaignSuggestion";
import FreshChatSuggestion from "./FreshChatSuggestion";
import NewCampaignChoice from "./NewCampaignChoice";
import BuildMethodChoice from "./BuildMethodChoice";
import PanelLinkButton from "./PanelLinkButton";
import { OpenResearchPanelCard } from "../OpenResearchPanelCard";
import OpenPageAnalysisCard from "../OpenPageAnalysisCard";
import { GeneratedImageList } from "../GeneratedImageCard";
import { GeneratedVideoList } from "../GeneratedVideoCard";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { choiceIdOf } from "@/lib/tutorial/choiceMessage";
import TutorialChoiceMessage from "@/components/features/tutorial/TutorialChoiceMessage";

// After an add_ad_set change is applied, if it carried an `ads` list, kick off
// building those creatives for the freshly-added set (the last one).
// Fire-and-forget: the request keeps the serverless function alive while it
// generates, and every plan surface shows the GENERATING state via the
// cohort-draft poll, so we don't block the card.
function maybeBuildAdSetCreatives(planId, appliedChanges, updatedPlan) {
  const addChange = (appliedChanges || []).find((c) => c?.field === "add_ad_set");
  const ads = addChange?.new_value?.ads;
  if (!planId || !updatedPlan?.plan_data) return;
  if (!Array.isArray(ads) || ads.length === 0) return;
  // The new set is the one buildAddAdSet appended — the last in the list.
  const adSetIndex = getAdSets(updatedPlan.plan_data).length - 1;
  if (adSetIndex < 0) return;
  fetch(`/api/plans/${planId}/build-ad-set-creatives`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ad_set_index: adSetIndex, ads }),
  })
    .then(async (res) => {
      const body = await res.json().catch(() => ({}));
      // Credits ran out partway through building this set. Raise the shared
      // signal so the billing modal opens with its Add credits path — otherwise
      // the ads simply stop appearing and nothing says why. creditState is the
      // balance AT REFUSAL, so the modal shows the right variant (buy more vs
      // flip on purchased credits you already own).
      if (body?.outOfCredits && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("blot:out-of-credits", {
            detail: {
              plan: body.creditState?.plan || "free",
              heldBack: body.creditState?.heldBack || false,
              purchasedDollars: body.creditState?.purchasedDollars || 0,
            },
          }),
        );
      }
    })
    .catch((err) => console.error("[chat:flow] build-ad-set-creatives failed to start", err));
  // The endpoint flips the cohort draft to GENERATING before it starts building,
  // but plan surfaces only poll WHILE generating. Revalidate the draft a beat
  // later so an open Creatives/Ad-sets/Plan tab notices the flip and starts its
  // own 2s poll. Two nudges cover a slow first write.
  const key = ["cohort-draft", planId];
  setTimeout(() => globalMutate(key), 700);
  setTimeout(() => globalMutate(key), 2000);
}


// ⚠️ RETUNED WHEN THE USER BUBBLE LEFT COAL FOR bg-card. These used to be the
// -on-dark set, correctly, because coal is a FIXED anchor that does not flip and
// a themed token painted on it is a light-mode bug. `bg-card` DOES flip
// (#1f1d26 dark, #ffffff light), so the bug is now the other way round: the
// -on-dark sweep and the bright fills were built for a permanently dark ground
// and measure 1.8-2.0 on a white bubble. Every one of these is now the themed
// member of its pair, which is the same set the AI's prose uses — the two sit on
// the same ramp now, so they can. Measured on bg-card, both themes: product
// 5.09 dark / 4.84 light, asset 5.09 / 5.35, unresolved 8.58 / 5.30. See
// globals.css above .brand-sweep-text before changing the bubble's surface —
// these numbers are a property of THAT token, not of these classes.
const USER_MENTION_COLORS = {
  product: "brand-sweep-text font-semibold",
  asset: "text-plum",
  unresolved: "text-apricot-deep/90 underline decoration-dotted decoration-apricot-deep/60 underline-offset-2",
};

// Phase 4I.4: plain-English verb for the user-facing message when the
// campaign picker was opened for a specific action.
const INTENT_MESSAGE_VERB = {
  pause: "Pause",
  resume: "Resume",
  scale: "Change the budget on",
  duplicate: "Duplicate",
  archive: "Archive",
};

// An AI message has no bubble, so these sit directly on the themed page ramp.
const AI_MENTION_COLORS = {
  asset: "text-plum",
  integration: "brand-sweep-text font-semibold",
};

/**
 * Inline "Go" chip — clickable affordance that submits the message
 * "Go" via onSendMessage. The AI writes [Go](/action/go) in the prose;
 * this component intercepts that URL pattern.
 *
 * `stale` disables the chip after the user has moved past this turn.
 * The intro-summary "Go" is meant for right-now confirmation. Once the
 * user types anything in chat, clicking Go in scrollback would re-confirm
 * an intent they've already moved past, so we lock it.
 */
function GoChip({ children, onSendMessage, stale }) {
  const disabled = !onSendMessage || stale;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSendMessage?.("Go")}
      title={stale ? "You've already moved past this — start a new turn to continue." : undefined}
      className="inline-flex items-center gap-0.5 mx-1 px-2.5 py-1 rounded-md bg-plum text-on-plum text-[11px] font-semibold leading-none align-middle hover:bg-plum/85 disabled:opacity-50 disabled:cursor-default disabled:hover:bg-plum transition-colors cursor-pointer"
    >
      <span>{children}</span>
      <ChevronRightSolid className="w-3 h-3" />
    </button>
  );
}

/** Markdown rendering for AI messages — clean, on-brand typography.
 *
 * Dark-mode hierarchy: light text on a dark ground blooms, so `font-semibold`
 * alone stops reading as emphasis once everything sits at full brightness.
 * Body prose therefore steps down to ~82% of the ink token in dark (still
 * ~11:1 on bg-paper) and full-brightness ink is reserved for `strong`,
 * headings and table headers — the same weight contrast light mode gets for
 * free. 82% is the floor that keeps body text comfortable to read straight
 * through; the emphasis step comes from bold sitting at 100%, not from
 * pushing body darker. Light mode is unchanged: dark-on-light bold already
 * reads heavier. */
const PROSE_BODY = "text-ink dark:text-ink/82";
function buildMarkdownComponents({ onSendMessage, goChipStale } = {}) { return {
  p: ({ children, node }) => {
    // Visual grouping: when a paragraph contains only a bold inline (i.e.
    // a "title-only" line like `**Brand kit**` from the intro-summary 3-line
    // blocks), drop the bottom margin to zero so the next paragraph (the
    // description) reads as a continuation of the title — same visual unit.
    // Regular paragraphs keep the normal mb-3 breathing room.
    const isTitleOnly = node?.children?.length === 1
      && node.children[0].type === "strong";
    return (
      <p className={`${isTitleOnly ? "mb-0" : "mb-3"} last:mb-0 ${PROSE_BODY} leading-relaxed`}>
        {children}
      </p>
    );
  },
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  // No color of its own: inherits body dimming in prose, and keeps full
  // brightness when nested inside a `strong` (bold-italic).
  em: ({ children }) => <em className="italic">{children}</em>,
  del: ({ children }) => <del className="line-through text-ink/50">{children}</del>,
  pre: ({ children }) => (
    // Fenced code block (```). The box lives here; the inner <code> renders plain
    // monospace so it doesn't pick up the inline-chip styling below.
    <pre className="my-3 overflow-x-auto rounded-lg border border-silver/40 bg-ink/[0.03] p-3 text-[12px] leading-relaxed text-ink/90 font-mono whitespace-pre">
      {children}
    </pre>
  ),
  code: ({ className, children }) => {
    // Block code (fenced) is wrapped in <pre> above — render it plain so the box,
    // not a chip, carries the styling. Inline `code` (single-backtick) is a UI
    // affordance the user scans (the @ in "Type `@` to reference a product");
    // default browser <code> is invisible in chat, so give it a plum chip.
    const isBlock = /language-/.test(className || "") || String(children).includes("\n");
    if (isBlock) return <code className={`${className || ""} font-mono`}>{children}</code>;
    return (
      <code className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-plum/12 text-plum font-mono text-[0.9em] font-medium border border-plum/15">
        {children}
      </code>
    );
  },
  ul: ({ children }) => (
    <ul className={`list-disc list-outside pl-5 my-3 space-y-2 ${PROSE_BODY} marker:text-ink/40 [&_li]:leading-relaxed [&_li>p]:inline [&_li>p]:mb-0`}>
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className={`list-decimal list-outside pl-5 my-3 space-y-2 ${PROSE_BODY} marker:text-ink/40 [&_li]:leading-relaxed [&_li>p]:inline [&_li>p]:mb-0`}>
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  h1: ({ children }) => <h1 className="text-[15px] font-semibold mt-6 mb-3 text-ink leading-tight">{children}</h1>,
  h2: ({ children }) => <h2 className="text-[14px] font-semibold mt-6 mb-2.5 text-ink leading-tight">{children}</h2>,
  h3: ({ children }) => <h3 className="text-[12px] font-semibold mt-5 mb-2 text-ink leading-tight">{children}</h3>,
  h4: ({ children }) => <h4 className="text-[12px] font-semibold mt-4 mb-1.5 text-ink/90 dark:text-ink leading-tight">{children}</h4>,
  hr: () => <hr className="my-4 border-slate/20" />,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-silver/40">
      <table className="w-full text-[11px] text-ink border-collapse">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-silver/30 text-left">{children}</thead>,
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: ({ children }) => <tr className="border-b border-silver/30 last:border-b-0 align-top">{children}</tr>,
  th: ({ children }) => <th className="px-3 py-2 font-semibold text-ink/90 dark:text-ink">{children}</th>,
  td: ({ children }) => <td className="px-3 py-2 text-ink/85 dark:text-ink/82 leading-relaxed">{children}</td>,
  img: ({ src, alt }) => {
    if (alt === "logo") {
      return <img src={src} alt="logo" className="inline-block w-10 h-10 rounded-md object-contain border border-silver/30" loading="lazy" />;
    }
    if (alt?.startsWith("thumb:")) {
      return <img src={src} alt={alt.slice(6)} className="inline-block w-12 h-12 rounded-md object-cover border border-silver/30 mr-1.5" loading="lazy" />;
    }
    return (
      <img src={src} alt={alt || ""} className="my-3 rounded-lg max-w-xs max-h-64 object-contain border border-silver/30" loading="lazy" />
    );
  },
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-ink/15 pl-4 my-3 text-[12px] text-ink/75 dark:text-ink/70 [&>p]:mb-1 [&>p:last-child]:mb-0 [&_strong:first-child]:text-ink [&_ul]:my-1 [&_ul]:pl-4 [&_ul]:space-y-0.5 [&_li]:pl-0">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => {
    if (href?.startsWith("/panel/")) {
      const path = href.replace("/panel/", "");
      const [panel, queryString] = path.split("?");
      const panelData = queryString
        ? Object.fromEntries(new URLSearchParams(queryString))
        : null;
      return <PanelLinkButton panel={panel} panelData={panelData}>{children}</PanelLinkButton>;
    }
    if (href?.toLowerCase() === "/action/go") {
      return <GoChip onSendMessage={onSendMessage} stale={goChipStale}>{children}</GoChip>;
    }
    // Strip internal app links the AI hallucinates (e.g. /home/...) — render as plain text
    if (!href || href.startsWith("/")) return <span>{children}</span>;
    return <a href={href} target="_blank" rel="noopener noreferrer" className="text-plum underline underline-offset-2 hover:text-plum/80">{children}</a>;
  },
}; }

// Collapse blank-line gaps before internal action/panel markdown links so
// they fold into the prior paragraph and render inline instead of being
// parsed as their own <p> block.
function inlinePanelLinks(md) {
  if (!md) return md;
  return md.replace(/\n[ \t]*\n+(\[[^\]\n]+\]\(\/(panel|action)\/[^)\n]+\))/g, " $1");
}

// Hide card markers ([[SETUP_CARD]], [[PROFIT_CARD]], [[FUNNEL_CARD]]) and
// partial mid-stream prefixes (e.g. "[[PROFIT_") so they never flash as
// literal text. Cards themselves are inserted via splitProseWithCards.
const CARD_MARKERS = ["[[SETUP_CARD]]", "[[PROFIT_CARD]]", "[[FUNNEL_CARD]]"];
function stripCardMarkers(content) {
  if (!content) return content;
  let s = content.replace(/\n*\[\[(SETUP_CARD|PROFIT_CARD|FUNNEL_CARD)\]\]\n*/g, "\n\n");
  // Strip any trailing partial marker (mid-stream).
  for (const full of CARD_MARKERS) {
    for (let i = full.length - 1; i > 0; i--) {
      if (s.endsWith(full.slice(0, i))) {
        s = s.slice(0, -i);
        return s;
      }
    }
  }
  return s;
}

function MessageContent({ content, isUser, variant, onSendMessage, goChipStale, products, assets }) {
  const isCampaign = variant === "campaign";
  const clean = isUser ? content : stripCardMarkers(content);
  const components = buildMarkdownComponents({ onSendMessage, goChipStale });

  if (!isUser) {
    return (
      <div className={`${PROSE_BODY} leading-relaxed text-[14px]`}>
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{inlinePanelLinks(clean) || ""}</ReactMarkdown>
      </div>
    );
  }

  // User messages in campaign chat: also markdown
  if (isCampaign) {
    return (
      <div className="text-[14px] leading-relaxed text-ink [&_strong]:font-semibold">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{inlinePanelLinks(clean)}</ReactMarkdown>
      </div>
    );
  }

  // User messages in home chat: plain text with mention highlighting.
  // parseContent is label-driven (longest-first) so multi-word product titles
  // like "@The Collection Snowboard: Liquid" highlight in full.
  const parts = parseContent(content, { products, assets });
  const colors = USER_MENTION_COLORS;
  return (
    <p className="whitespace-pre-wrap leading-relaxed text-ink text-[14px]">
      {parts.map((part, index) => {
        if (part.type === "mention") {
          const styleKey = part.unresolved ? "unresolved" : part.mentionType;
          return (
            <span key={index} className={`font-medium ${colors[styleKey] || ""}`}>
              {part.content}
            </span>
          );
        }
        return <span key={index}>{part.content}</span>;
      })}
    </p>
  );
}

// Render the assistant prose. The legacy deterministic strategist cards
// (setup, profit) were removed with the phase-machine — planning is now
// purely chat-driven, so this just renders the message prose.
function renderProseWithCards({ message, variant, onSendMessage, goChipStale }) {
  const content = message.content || "";
  return <MessageContent content={content} isUser={false} variant={variant} onSendMessage={onSendMessage} goChipStale={goChipStale} />;
}

export default memo(function ChatMessage({ message, isThinking = false, isStreaming = false, showCaret = true, variant, thinkingStep, pipelineSteps, conversationId, isLatestPendingMessage = false, isLatestActivePlanEdit = false, redraftSuperseded = false, redraftInherited = null, goChipStale = false, onPlanEditApply, currentPlan = null, onRefetchMessages, onRejectWithFollowUp, onSendMessage, onChoiceSelected, onProductSelectionConfirm, onProductSelectionSelected, hiddenChoiceMessageIds, hiddenProductSelectionMessageIds, businessAddressResolution = null, productSelectionCompletedCount, cascadedPendingAction, onCascadedPendingActionChange, onViewPlan, onUploadFile, onNewChat, latestPlanMessageId, planRevising, planViewed, chatImages, products = [], assets = [] }) {
  const isUser = message?.role === "user";

  // Hooks run BEFORE any early return, always. This component returns early for
  // a thinking indicator, a missing message, and a hidden user message, and
  // these three used to sit below all of that — so a render that took an early
  // exit called three fewer hooks than one that didn't. React identifies hook
  // state by call ORDER, so the moment a single mounted message crosses one of
  // those branches (a streaming message finishing its thinking phase is exactly
  // that) the slots shift underneath it and state is read from the wrong hook.
  const [localCascaded, setLocalCascaded] = useState(null);
  const [rejected, setRejected] = useState(false);
  const { openPanel } = useWorkspace();

  if (isThinking) {
    return (
      <div className="py-3">
        <ThinkingIndicator step={thinkingStep} cycling pipelineSteps={pipelineSteps} />
      </div>
    );
  }

  if (!message) return null;

  // User message — right-aligned bubble, Blot's prose left. Same shape as the
  // /start onboarding transcript (LeadFlow/Transcript.jsx), which is the read
  // this replicates: the two speakers alternate sides, so the eye can find its
  // own turns by position alone without reading a word.
  if (isUser) {
    if (message.metadata?._hidden) return null;
    return (
      <div className="py-2 flex justify-end">
        {/* ⚠️ bg-card, NOT bg-coal, AND THE RADIUS IS MIRRORED. coal is a fixed
            dark anchor that does not flip with the theme — fine when the bubble
            was the only dark thing in a light column, wrong now that the chat
            column IS dark (see WorkspaceShell), where coal is barely a step off
            the ground in dark and is an inverted blob in light. The square
            corner moves bottom-left to bottom-right so the tail still points at
            the speaker's own side.

            ⚠️ bg-card RATHER THAN THE bg-raised THE ONBOARDING TRANSCRIPT USES,
            and the difference is measured, not taste. That transcript carries
            plain sentences; this bubble carries @product and #asset mentions,
            and on raised (#2b2934) plum falls to 4.37 — under the 4.5 floor the
            whole palette is built to hold. On card it is 5.09, which is the
            surface every ramp in globals.css was measured against. card is also
            what the ramp means: cards and inputs, where raised is popovers and
            modals. In light the two tokens are the same #ffffff, so this
            is a dark-mode decision only.

            Anything styled for the inside of this bubble lives in
            USER_MENTION_COLORS. */}
        <div
          className="inline-block bg-card text-ink px-3.5 py-2 max-w-[85%] text-sm"
          style={{ borderRadius: "12px 12px 0 12px" }}
        >
          {/* A button-fired message says more to Blot than a person would type:
              the redraw ask carries "show me the new version for approval
              before changing anything", which is plumbing addressed to the
              model. `display_text` is what the USER meant by the click, so the
              bubble reads like something they'd say. Same message either way. */}
          <MessageContent
            content={message.metadata?.display_text || message.content}
            isUser={true}
            variant={variant}
            products={products}
            assets={assets}
          />
        </div>
      </div>
    );
  }

  const hasPlanDocument = Boolean(
    message.metadata?.plan_id && message.metadata?.plan_data
  );
  const hasBudgetConfirmChoice = message.metadata?.prompt_for_choice?.type === "budget_confirm";
  const hasProductSelectionChoice = message.metadata?.prompt_for_choice?.type === "product_selection";
  const shouldShowBudgetConfirmChoice =
    hasBudgetConfirmChoice && !hiddenChoiceMessageIds?.has(message.id);
  const hasBusinessAddressChoice = message.metadata?.prompt_for_choice?.type === "business_address";
  // Once resolved (user entered an address or typed past the card), the durable
  // derived state replaces the live card with an italic recap — see below.
  const shouldShowBusinessAddressChoice =
    hasBusinessAddressChoice && !businessAddressResolution && !hiddenChoiceMessageIds?.has(message.id);
  /**
   * ⚠️ THE CARD STAYS INTERACTIVE AFTER THE CONVERSATION MOVES ON. Unlike the
   * other choices, this one is deliberately NOT hidden once the user types past
   * it: they are allowed to keep talking and come back to map later, and the
   * card is the only place the mapping can be done. Hiding it would strand them
   * with a question Blot keeps referring to and no way to answer it. The card
   * locks itself once saved or skipped.
   */
  const hasPixelEventMap = message.metadata?.prompt_for_choice?.type === "pixel_event_map";
  const shouldShowProductSelectionChoice =
    hasProductSelectionChoice &&
    !hiddenProductSelectionMessageIds?.has(message.id);
  const hasCampaignSelection = message.metadata?.prompt_for_choice?.type === "campaign_selection";
  const shouldShowCampaignSelection = hasCampaignSelection && !hiddenChoiceMessageIds?.has(message.id);
  const hasAdAccountSelection = message.metadata?.prompt_for_choice?.type === "ad_account_selection";
  const shouldShowAdAccountSelection = hasAdAccountSelection && !hiddenChoiceMessageIds?.has(message.id);
  // AI message - left justified, no bubble, just text; show ApprovalCard when pending_action
  const cascaded = cascadedPendingAction !== undefined ? cascadedPendingAction : localCascaded;
  const setCascaded = onCascadedPendingActionChange || setLocalCascaded;
  const pendingAction = cascaded || message.metadata?.pending_action;

  const handleApprovalSuccess = (result) => {
    if (result?.creative_batch_pending) {
      setCascaded?.(result.creative_batch_pending);
    } else if (result?.final_review_pending) {
      setCascaded?.(result.final_review_pending);
    } else if (result?.action === "approve_final_review" && result?.payload) {
      setCascaded?.(result);
    } else if (result?.success && result?.experiment_id && pendingAction?.action === "approve_creative_batch") {
      // Creative batch approve succeeded but no image_text_selection_pending — don't clear; avoid regressing to campaign draft
      return;
    } else {
      setCascaded?.(null);
      onRefetchMessages?.();
    }
  };

  const handleRegenerateSuccess = (newPendingAction) => {
    if (newPendingAction) setCascaded?.(newPendingAction);
  };

  const handleReject = () => {
    setRejected(true);
    setCascaded?.(null);
    const followUp = "No thanks, I'll pass on this.";
    onRejectWithFollowUp?.(followUp);
    onRefetchMessages?.();
  };

  /**
   * ⚠️ A WALKTHROUGH ANSWER REPLACES THE PROSE, IT DOES NOT SIT BESIDE IT. The row
   * stores one or two sentences as its text — the history the model reads, and the
   * fallback for anything that does not know the marker — while the rendered block
   * is built from the script. Rendering both would say the opening line twice.
   * See lib/tutorial/choiceMessage.js.
   */
  const choiceId = choiceIdOf(message);
  if (choiceId) {
    return (
      <div id={message.id ? `message-${message.id}` : undefined}>
        <TutorialChoiceMessage choiceId={choiceId} messageId={message.id} />
      </div>
    );
  }

  return (
    <div
      id={message.id ? `message-${message.id}` : undefined}
      className="py-3 data-[pulse=true]:ring-2 data-[pulse=true]:ring-plum data-[pulse=true]:ring-offset-2 data-[pulse=true]:rounded-lg transition-shadow duration-300"
    >
      <AgentLabel mode={message.metadata?.mode} agentType={message.metadata?.agent_type} />
      <div className="w-full text-ink leading-relaxed text-sm">
        {renderProseWithCards({ message, variant, onSendMessage, goChipStale })}
        {Array.isArray(message.metadata?.generated_images) && message.metadata.generated_images.length > 0 && (
          <GeneratedImageList
            entries={message.metadata.generated_images}
            messageId={message.id}
            onSaved={onRefetchMessages || undefined}
          />
        )}
        {Array.isArray(message.metadata?.generated_videos) && message.metadata.generated_videos.length > 0 && (
          <GeneratedVideoList
            entries={message.metadata.generated_videos}
            messageId={message.id}
            onSaved={onRefetchMessages || undefined}
          />
        )}
        {shouldShowBudgetConfirmChoice && (
          <BudgetConfirmChoice
            onSelect={(value) => {
              onSendMessage?.(value);
              onChoiceSelected?.(message.id);
            }}
            disabled={!onSendMessage}
          />
        )}
        {shouldShowBusinessAddressChoice && (
          <BusinessAddressChoice
            reason={message.metadata?.prompt_for_choice?.reason}
            onConfirm={(text, extraBody) => {
              // extraBody carries { campaign_address, save_to_brand_kit } as
              // top-level chat-stream body keys (3rd arg → additionalExtraBody).
              onSendMessage?.(text, undefined, extraBody);
              onChoiceSelected?.(message.id);
            }}
            disabled={!onSendMessage}
          />
        )}
        {hasBusinessAddressChoice && businessAddressResolution && (
          <p className="mt-3 text-[13px] italic text-slate">
            {businessAddressResolution.status === "entered"
              ? `Address entered: ${businessAddressResolution.display}`
              : "Address entered: skipped"}
          </p>
        )}
        {hasPixelEventMap && (
          <PixelEventMapCard
            onConfirm={(text) => onSendMessage?.(text)}
            disabled={!onSendMessage}
          />
        )}
        {shouldShowProductSelectionChoice && (
          <ProductSelectionChoice
            imageUrls={message.metadata?.prompt_for_choice?.image_urls || []}
            recommended={message.metadata?.prompt_for_choice?.recommended ?? 2}
            message={message.metadata?.prompt_for_choice?.message}
            onConfirm={(selectedUrls) => {
              onProductSelectionConfirm?.(selectedUrls);
              onProductSelectionSelected?.(message.id, selectedUrls.length);
            }}
            disabled={!onProductSelectionConfirm}
          />
        )}
        {hasProductSelectionChoice && !shouldShowProductSelectionChoice && productSelectionCompletedCount?.get?.(message.id) != null && (
          <p className="mt-3 text-xs text-slate italic">
            {productSelectionCompletedCount.get(message.id)} {productSelectionCompletedCount.get(message.id) === 1 ? "image" : "images"} selected
          </p>
        )}
        {shouldShowCampaignSelection && (
          <CampaignSelectionChoice
            // The asking tool's own question. Without it the card renders unlabelled —
            // ChoiceList's `label` is an aria-label and nothing more.
            prompt={message.metadata?.prompt_for_choice?.display_text}
            campaigns={message.metadata?.prompt_for_choice?.campaigns || []}
            totalCount={message.metadata?.prompt_for_choice?.total_count}
            hasMore={message.metadata?.prompt_for_choice?.has_more}
            adAccountId={message.metadata?.prompt_for_choice?.ad_account_id}
            onSelect={({ id, name }) => {
              // Phase 4I.4: when the picker was opened for a specific action
              // (intent set on the prompt_for_choice), ship the selected
              // campaign + intent through extraMetadata so the stream route
              // assembles its context and calls the real action tool. Without
              // an intent, open the campaign's Blot's Analysis panel and let the
              // user run the report from the Analyze/Reanalyze button.
              const intent = message.metadata?.prompt_for_choice?.intent;
              const replyText = message.metadata?.prompt_for_choice?.reply_text;
              if (replyText) {
                // The asking tool wrote the follow-up, so send that and stay put. Used
                // by campaign planning, where the question is "which of your past
                // campaigns is the fair comparison" — opening a panel or starting an
                // analysis would abandon the plan they are in the middle of.
                onSendMessage?.(replyText.replace("{name}", name), {
                  selectedCampaignId: id,
                  ...(intent ? { selectedIntent: intent } : {}),
                });
              } else if (intent) {
                const verb = INTENT_MESSAGE_VERB[intent] || intent;
                onSendMessage?.(`${verb} ${name}`, {
                  selectedCampaignId: id,
                  selectedIntent: intent,
                });
              } else {
                // View-only handoff: don't jump into an analysis. Send a one-line
                // turn (the stream route turns selectedCampaignId into a directive
                // that has Blot point the user at the Analyze/Reanalyze button,
                // NOT run the report), then open the campaign panel straight to
                // Blot's Analysis. The picker carries the Meta campaign id, which
                // the /api/campaigns/[id] route resolves via meta_campaign_id.
                onSendMessage?.(`Open ${name}`, { selectedCampaignId: id });
                openPanel("campaigns", { campaignId: id, tab: "report" });
              }
              onChoiceSelected?.(message.id);
            }}
            disabled={!onSendMessage}
          />
        )}
        {shouldShowAdAccountSelection && (
          <AdAccountSelectionChoice
            accounts={message.metadata?.prompt_for_choice?.accounts || []}
            onSelect={({ id, name }) => {
              // Scope the next turn to the chosen account. selectedAdAccountId rides
              // extraMetadata into the stream route, which stores it on the conversation.
              //
              // ⚠️ THE REPLY IS THE ASKING TOOL'S TO CHOOSE. This used to always send
              // "Show me campaigns in X" — correct for the analyst, and a derailment
              // when the question came from campaign planning, where the owner would
              // pick an account and get a campaign list instead of their plan.
              const replyText =
                message.metadata?.prompt_for_choice?.reply_text?.replace("{name}", name)
                || `Show me campaigns in ${name}`;
              onSendMessage?.(replyText, { selectedAdAccountId: id });
              onChoiceSelected?.(message.id);
            }}
            disabled={!onSendMessage}
          />
        )}
        {message.metadata?.see_campaign && (
          <SeeCampaignCard
            campaignId={message.metadata.see_campaign.campaign_id}
            conversationId={conversationId}
          />
        )}
        {message.metadata?.suggest_new_chat && onNewChat && (
          <NewCampaignSuggestion
            product={message.metadata.detected_product}
            onStartNew={onNewChat}
          />
        )}
        {message.metadata?.new_chat_nudge && onNewChat && (
          <FreshChatSuggestion
            nudge={message.metadata.new_chat_nudge}
            onStartNew={onNewChat}
          />
        )}
        {message.metadata?.build_method_choice && !hiddenChoiceMessageIds?.has(message.id) && (
          <BuildMethodChoice
            onBlotBuilds={() => {
              onChoiceSelected?.(message.id);
              // The chat IS the Blot-builds path — hand it back to Blot with the
              // answer recorded, and it carries on from what they already said.
              onSendMessage?.("Go ahead and build it.", { buildMethod: "blot" });
            }}
            onOwnerBuilds={() => {
              onChoiceSelected?.(message.id);
              // Same two steps the "+ Campaign" manual path runs: which product,
              // then the builder. The Campaigns panel owns both, so this opens it
              // on the product question rather than rebuilding the flow in chat.
              openPanel("campaigns", { create: "manual" });
            }}
            disabled={!onSendMessage}
          />
        )}
        {message.metadata?.new_campaign_choice && !hiddenChoiceMessageIds?.has(message.id) && (
          <NewCampaignChoice
            onEditCurrent={() => {
              onChoiceSelected?.(message.id);
              onSendMessage?.("I'd like to edit the current plan.");
            }}
            onStartNew={() => {
              onChoiceSelected?.(message.id);
              onNewChat?.();
            }}
          />
        )}
        {hasPlanDocument && latestPlanMessageId && message.id !== latestPlanMessageId && (
          <p className="mt-3 text-xs text-slate italic">Plan updated</p>
        )}
        {hasPlanDocument && (!latestPlanMessageId || message.id === latestPlanMessageId) && planRevising && (
          <p className="mt-3 text-xs text-slate italic">Revising plan...</p>
        )}
        {/* The landing-page check speaks through Blot's reply now (buildDestinationCheckNote),
            not a card under the plan. The full list stays on the Review step. */}
        {message.metadata?.page_analysis_offer && (
          <OpenPageAnalysisCard offer={message.metadata.page_analysis_offer} />
        )}
        {message.metadata?.research_results && (
          <OpenResearchPanelCard research={message.metadata.research_results} />
        )}
        {/* A page Blot read this turn is reported in the reply itself, in words. No card. */}
        {message.metadata?.tool_error && (() => {
          // When the error maps to a known integration-missing state (Meta not
          // connected, no products, brand kit not set, etc.), the LLM's prose
          // already explains the situation conversationally — just render the
          // panel-link CTA inline so the user has a clear next step. Skipping
          // the red "Couldn't complete" card avoids the duplicate-response UX
          // we saw on the "how are my ads doing?" flow.
          // For unrecognized errors (no panel-link match), surface the card
          // so the user sees the technical reason — those are real bugs.
          const link = getPanelLink(message.metadata.tool_error.error);
          if (link) {
            return <PanelLinkButton panel={link.panel}>{link.label}</PanelLinkButton>;
          }
          return <ToolErrorCard toolError={message.metadata.tool_error} />;
        })()}
        {isStreaming && showCaret && (
          <span
            className="inline-block w-[2px] h-[1.1em] bg-plum ml-0.5 align-middle animate-typewriter-caret"
          />
        )}
        {message.metadata?.stopped && !isStreaming && (
          // The reply was cut short — the user stopped it (Stop button / Esc) or
          // left the page mid-stream. A small, plain marker so a partial never
          // reads as a finished reply.
          <div className="mt-2 text-xs text-slate italic">Interrupted</div>
        )}
        {message.metadata?.report?.campaign_entity_id && (
          <ReportLinkCard
            campaignEntityId={message.metadata.report.campaign_entity_id}
            headline={message.metadata.report.headline}
          />
        )}
      </div>
      {!rejected && pendingAction && pendingAction.action === "update_plan" && (
        <PlanEditApprovalCard
          pendingAction={pendingAction}
          isStale={!isLatestActivePlanEdit && (message.metadata?.pending_action_status || "pending") === "pending"}
          appliedStatus={message.metadata?.pending_action_status || null}
          appliedChanges={message.metadata?.applied_changes || null}
          // Streaming inserts an optimistic message with id "temp-<uuid>" before
          // the real DB row exists. Apply must be disabled until the real id
          // arrives or the PATCH /api/messages/[id] call would target an invalid
          // UUID, fail with a 500, and leave the card in a falsely-applied state.
          messageIdReady={Boolean(message.id) && !String(message.id).startsWith("temp-")}
          onApply={async (changesToApply, { useBlotVersion }) => {
            if (!onPlanEditApply) return;
            const { updates, regenerate } = buildPlanEditPayload({
              changes: changesToApply,
              evaluation: pendingAction.payload?.evaluation,
              useBlotVersion,
              // Required so semantic fields (region, optimization event, AOV,
              // test scale) fan out against the live plan_data.
              planData: currentPlan?.plan_data || pendingAction.payload?.plan_snapshot || null,
            });
            const updatedPlan = await onPlanEditApply(updates, { regenerate, editSource: "chat" });
            // If the applied bundle added a set with ads, build its creatives now.
            maybeBuildAdSetCreatives(
              pendingAction.payload?.plan_id || currentPlan?.id,
              changesToApply,
              updatedPlan,
            );
            return updatedPlan;
          }}
          onPersistStatus={async ({ status, appliedChanges }) => {
            // Defensive: never PATCH a temp id even if the button somehow fires.
            if (!message.id || String(message.id).startsWith("temp-")) return;
            try {
              const res = await fetch(`/api/messages/${message.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  pending_action_status: status,
                  applied_changes: appliedChanges,
                }),
              });
              if (!res.ok) {
                const body = await res.text().catch(() => "");
                console.error("[plan-edit] persist status failed", res.status, body);
                return;
              }
              onRefetchMessages?.();
            } catch (err) {
              // Surface the error in the console instead of silently swallowing —
              // the local card state still shows applied, but the persistence
              // failure is a real bug we want to know about next time.
              console.error("[plan-edit] persist status threw", err);
            }
          }}
        />
      )}
      {pendingAction && pendingAction.action === "campaign_action" && (
        <CampaignActionApprovalCard
          pendingAction={pendingAction}
          messageId={message.id}
          appliedStatus={message.metadata?.pending_action_status || null}
          appliedResult={message.metadata?.applied_changes?.execute_result || null}
          onApplied={handleApprovalSuccess}
          onDismissed={handleReject}
          onRefetchMessages={onRefetchMessages}
        />
      )}
      {pendingAction && pendingAction.action === "multi_action" && (
        <MultiActionApprovalCard
          pendingAction={pendingAction}
          messageId={message.id}
          appliedStatus={message.metadata?.pending_action_status || null}
          appliedResult={message.metadata?.applied_changes || null}
          onApplied={handleApprovalSuccess}
          onDismissed={handleReject}
          onRefetchMessages={onRefetchMessages}
        />
      )}
      {/*
        CreativePlanApprovalCard branch removed (2026-05-26). Angle approval
        is fully chat-native: Blot proposes angles in prose, user agrees in
        chat, confirm_creative_plan tool fires and starts generation
        immediately. No card surface.
      */}
      {pendingAction && pendingAction.action === "propose_ad_regeneration" && (
        <AdRegenerationApprovalCard
          pendingAction={pendingAction}
          messageId={message.id}
          superseded={redraftSuperseded}
          inheritedChanges={redraftInherited}
          appliedStatus={message.metadata?.pending_action_status || null}
          appliedResult={message.metadata?.applied_changes || null}
          messageIdReady={Boolean(message.id) && !String(message.id).startsWith("temp-")}
          onRefetchMessages={onRefetchMessages}
          onPersistStatus={async ({ status, appliedChanges }) => {
            if (!message.id || String(message.id).startsWith("temp-")) return;
            // Errors propagate to the card on purpose: it holds the button in
            // its loading state until this settles, so swallowing a failure here
            // would spin, stop, and leave the card looking untouched with no
            // explanation.
            const res = await fetch(`/api/messages/${message.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pending_action_status: status, applied_changes: appliedChanges }),
            });
            if (!res.ok) {
              console.error("[propose-ad-regeneration] persist status failed", res.status);
              throw new Error("Couldn't save that. Try again.");
            }
            onRefetchMessages?.();
          }}
        />
      )}
      {pendingAction && pendingAction.action === "request_asset_upload" && (
        <AssetUploadPromptCard
          pendingAction={pendingAction}
          appliedStatus={message.metadata?.pending_action_status || null}
          onPersistStatus={async ({ status, appliedChanges }) => {
            if (!message.id || String(message.id).startsWith("temp-")) return;
            try {
              await fetch(`/api/messages/${message.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ pending_action_status: status, applied_changes: appliedChanges }),
              });
              onRefetchMessages?.();
            } catch (err) {
              console.error("[request-asset-upload] persist status threw", err);
            }
          }}
        />
      )}
      {!rejected && pendingAction
        && pendingAction.action !== "update_plan"
        && pendingAction.action !== "campaign_action"
        && pendingAction.action !== "multi_action"
        && pendingAction.action !== "propose_ad_regeneration"
        && pendingAction.action !== "request_asset_upload"
        && isLatestPendingMessage && (
        <ApprovalCard
          pendingAction={pendingAction}
          conversationId={conversationId}
          onSuccess={handleApprovalSuccess}
          onReject={handleReject}
          onRegenerateSuccess={pendingAction?.action === "approve_creative_batch" ? handleRegenerateSuccess : undefined}
        />
      )}
    </div>
  );
});
