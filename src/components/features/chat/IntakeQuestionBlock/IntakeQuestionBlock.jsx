"use client";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import IntakeQuestionCard from "./IntakeQuestionCard";
import IntakeProductPickerCard from "./IntakeProductPickerCard";
import IntakeDestinationCard from "./IntakeDestinationCard";
import IntakeBrandEconomicsCard from "./IntakeBrandEconomicsCard";
import IntakeConfirmCard from "./IntakeConfirmCard";
import IntakeHistoricalDataCard from "./IntakeHistoricalDataCard";
import IntakeObjectiveCard from "./IntakeObjectiveCard";
import IntakeMetaPixelCard from "./IntakeMetaPixelCard";
import IntakeGeoCard from "./IntakeGeoCard";
import IntakeCustomerListCard from "./IntakeCustomerListCard";
import IntakeSubNicheCard from "./IntakeSubNicheCard";
import BudgetImpactSimulator from "./BudgetImpactSimulator";
import IntakeDraftingState from "./IntakeDraftingState";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { recommendGoalOptions } from "@/playbooks/goalRecommendationPlaybook";
import { useBrandKit } from "@/hooks";

const CANCEL_THRESHOLD = 0;

// sub_niche sits right after product_details because it's a product-level
// compliance characterization ("is this specific product a regulated thing?"),
// not a gotcha saved for review. Conditionally included — only rendered when
// the user's industry has a subNiche definition (Finance, Legal, Mobile Apps).
// `pixel` sits right after `objective` — picking a pixel (or explicitly
// skipping to link-click) BEFORE product/budget math means the plan that
// generates reflects the user's actual optimization path. Only renders for
// Sales today (Leads + App are `coming_soon`; see IntakeObjectiveCard).
const ALL_STEPS = ["objective", "pixel", "product_pick", "product_details", "sub_niche", "historical_data", "budget", "brand_economics", "geo", "customer_list", "confirm"];

const STEP_TIPS = {
  objective: "Blot already has a recommendation based on your business — change it if something else fits better.",
  pixel: "Pixels track events such as purchases, add to carts, and link clicks.",
  product_pick: "One product per campaign.",
  product_details: "Where should clicks land?",
  sub_niche: "Meta requires specific category declarations for regulated products — this keeps your ads delivering.",
  historical_data: "Past ad performance helps Blot set smarter budgets and goals.",
  geo: "Blot targets the US by default. You can narrow to specific states if your product is regional.",
  customer_list: "Help Meta find more customers like your best ones.",
  budget: "Blot picks your budget, or set your own.",
  brand_economics: "Blot uses these to check whether your ad spend can stay profitable. Real numbers beat guesses.",
};

/** Derive active steps for this user. sub_niche is dropped unless the
 *  user's industry has a subNiche definition (Finance, Legal, Mobile Apps). */
function getSteps(industryLabel) {
  const industry = getIndustryByLabel(industryLabel);
  if (industry?.subNiche) return ALL_STEPS;
  return ALL_STEPS.filter((s) => s !== "sub_niche");
}

/**
 * Main intake wizard — renders one question card at a time with slide transitions.
 * Product Pick → Product Details → Budget → Review & Confirm.
 */
export default function IntakeQuestionBlock({
  intakeData,
  onSubmit,
  onCancel,
  onChatAbout,
  onUploadFile,
  onProgressChange,
  disabled,
  initialAnswers,
  initialStep,
  suggestedAnswers,
  chatImages,
  drafting,
}) {
  // Prefer the LIVE brand kit industry over the snapshotted intakeData value.
  // Reason: if the user opens BrandKitPanel mid-intake and saves a new industry,
  // the steps list needs to recompute — the sub-niche step should appear
  // (Legal / Finance / Mobile Apps / Automotive / Real Estate / Nonprofit) or
  // disappear depending on the new pick. intakeData is snapshotted at the
  // time the intake message was created, so reading it alone means the user
  // would have to restart intake to see the right questions — bad UX.
  const { business: liveBusiness } = useBrandKit();
  const industryLabel = liveBusiness?.industry || intakeData?.industryCategory || null;
  const steps = useMemo(() => getSteps(industryLabel), [industryLabel]);

  // Live-derive the recommended objective from the current brand kit so the
  // "Blot recommends" accent tracks industry changes made in BrandKitPanel
  // mid-intake. Falls back to the server-computed value from intakeData when
  // the brand kit hasn't loaded yet (avoids a flash of the wrong pick on
  // first render). Server and client call the same pure playbook, so the
  // two can't drift.
  const recommendedObjective = useMemo(() => {
    if (!liveBusiness?.industry) {
      return intakeData?.recommendations?.suggestedObjective || "OUTCOME_SALES";
    }
    const kitShape = {
      industry: liveBusiness.industry,
      website_url: liveBusiness.source_url,
    };
    return recommendGoalOptions(kitShape).topPicks[0]?.objectiveKey || "OUTCOME_SALES";
  }, [liveBusiness?.industry, liveBusiness?.source_url, intakeData?.recommendations?.suggestedObjective]);

  const cleanInitial = initialAnswers
    ? (() => { const { additional_notes, ...rest } = initialAnswers; return rest; })()
    : {};
  const hasInitial = Object.keys(cleanInitial).length > 0;
  const startingAnswers = hasInitial ? cleanInitial : (suggestedAnswers || {});

  const [currentStep, setCurrentStep] = useState(
    initialStep != null ? initialStep : hasInitial ? steps.length - 1 : 0
  );
  const [answers, setAnswers] = useState(startingAnswers);
  const [drafts, setDrafts] = useState({});
  const [direction, setDirection] = useState(1);

  // Prefetch campaign data on mount so step 3 doesn't need to load
  const [campaignFetch, setCampaignFetch] = useState({ phase: "loading", campaigns: null });
  const hasFetched = useRef(false);

  // Scroll-on-step-change: each step's content has a different natural height,
  // so when the user advances, the block grows or shrinks inside the chat
  // stream. Without this, short→tall transitions push the Continue button
  // below the fold. On every step change we scroll the block's top into the
  // scroll container so the full question is visible from the top.
  const blockRef = useRef(null);
  const hasScrolledOnceRef = useRef(false);

  const fetchCampaigns = useCallback(async () => {
    setCampaignFetch({ phase: "loading", campaigns: null });
    try {
      const res = await fetch("/api/ads/meta/campaigns?datePreset=maximum");
      if (!res.ok) { setCampaignFetch({ phase: "no_integration", campaigns: null }); return; }
      const data = await res.json();
      const withSpend = (data.campaigns || []).filter((c) => c.insights?.spend > 0);
      if (!withSpend.length) { setCampaignFetch({ phase: "no_campaigns", campaigns: [] }); return; }
      setCampaignFetch({ phase: "select", campaigns: withSpend });
    } catch {
      setCampaignFetch({ phase: "no_integration", campaigns: null });
    }
  }, []);

  useEffect(() => {
    if (!hasFetched.current) {
      hasFetched.current = true;
      fetchCampaigns();
    }
  }, [fetchCampaigns]);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [editingFromConfirm, setEditingFromConfirm] = useState(false);

  useEffect(() => {
    onProgressChange?.(currentStep, answers);
  }, [currentStep, answers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep currentStep aligned to the same stepKey when `steps` changes shape.
  // When industry changes mid-intake via BrandKitPanel, sub_niche appears or
  // disappears, which shifts every later step's index. Without this, a user
  // on "historical_data" (index 3 without sub_niche) would suddenly land on
  // "sub_niche" (index 3 with sub_niche) — confusing. We track the stepKey
  // they're viewing and re-find its index in the new array.
  const prevStepsRef = useRef(steps);
  useEffect(() => {
    const prev = prevStepsRef.current;
    if (prev === steps) return;
    const prevKey = prev[currentStep];
    prevStepsRef.current = steps;
    if (!prevKey) return;
    const newIdx = steps.indexOf(prevKey);
    if (newIdx >= 0 && newIdx !== currentStep) {
      setCurrentStep(newIdx);
    } else if (newIdx < 0) {
      // Current step was removed (e.g. user was on sub_niche, industry changed
      // to a non-regulated one). Clamp to a valid index — the step at the same
      // position in the new array, which is the logical next step.
      setCurrentStep(Math.min(currentStep, steps.length - 1));
    }
  }, [steps, currentStep]);

  // Clear stale sub_niche in two cases:
  //   1. New industry has no sub-niche at all (step removed) — stored answer
  //      would silently leak into plan_data at submit and show a ghost row
  //      on the confirm card.
  //   2. New industry DOES have sub-niche, but the stored id isn't one of the
  //      new industry's options (e.g. user switched Finance → Legal: the
  //      "credit_products" id isn't in Legal's options). Without clearing,
  //      the user's original compliance intent gets silently dropped by
  //      resolveMetaSpecialCategories at push time — better to force a
  //      fresh answer against the new industry's actual options.
  useEffect(() => {
    if (!answers.sub_niche) return;
    const needsClear = (() => {
      if (!steps.includes("sub_niche")) return true;
      const industry = getIndustryByLabel(industryLabel);
      const validIds = industry?.subNiche?.options?.map((o) => o.id) || [];
      return !validIds.includes(answers.sub_niche.id);
    })();
    if (needsClear) {
      setAnswers((a) => {
        const n = { ...a };
        delete n.sub_niche;
        return n;
      });
    }
  }, [steps, industryLabel, answers.sub_niche]);

  // Keep the full intake block in view after a step change. Delay so the
  // slide transition (200ms) settles and the final step height is known
  // before we scroll. Skip the very first render so we don't yank the chat
  // view on mount — the chat history's own auto-scroll handles that.
  useEffect(() => {
    if (!hasScrolledOnceRef.current) {
      hasScrolledOnceRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      blockRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 260);
    return () => clearTimeout(timer);
  }, [currentStep]);

  const stepKey = steps[currentStep];
  const isConfirmStep = stepKey === "confirm";
  const questionData = intakeData?.[stepKey];

  const goToConfirm = useCallback(() => {
    setDirection(1);
    setCurrentStep(steps.length - 1);
    setEditingFromConfirm(false);
  }, [steps.length]);

  const advance = useCallback(() => {
    if (editingFromConfirm) { goToConfirm(); return; }
    setDirection(1);
    setCurrentStep((s) => Math.min(s + 1, steps.length - 1));
  }, [editingFromConfirm, goToConfirm, steps.length]);

  const goBack = useCallback((toStep, fromEdit = false) => {
    const idx = typeof toStep === "string" ? steps.indexOf(toStep) : toStep;
    if (idx >= 0 && idx < steps.length) {
      if (!fromEdit) setEditingFromConfirm(false);
      setDirection(-1);
      setCurrentStep(idx);
    }
  }, [steps]);

  const handleChatAbout = useCallback((key) => {
    onChatAbout?.(key, currentStep, answers, intakeData?.[key]);
  }, [onChatAbout, currentStep, answers, intakeData]);

  const handleSelect = useCallback(
    (key, value) => {
      setAnswers((prev) => {
        const next = { ...prev, [key]: value };
        // When a different product is selected, clear dependent steps so they re-initialize
        if (key === "product_pick") {
          const prevId = prev.product_pick?.id;
          const newId = value?.id;
          const sameProduct = prevId && newId && prevId === newId;
          if (!sameProduct) {
            delete next.product_details;
            delete next.historical_data;
            setDrafts((d) => { const n = { ...d }; delete n.product_details; return n; });
          }
        }
        return next;
      });
      advance();
    },
    [advance]
  );

  const handleSkip = useCallback(
    (key) => {
      setAnswers((prev) => ({ ...prev, [key]: { label: "Skipped", skipped: true } }));
      advance();
    },
    [advance]
  );

  const handleSubmit = useCallback((confirmData) => {
    const finalAnswers = { ...answers };
    if (confirmData?.objective) finalAnswers.objective = confirmData.objective;
    if (confirmData?.optimizationEvent) finalAnswers.optimizationEvent = confirmData.optimizationEvent;
    onSubmit?.(finalAnswers);
  }, [answers, onSubmit]);

  const handleCancel = useCallback(() => {
    const answeredCount = Object.keys(answers).length;
    if (answeredCount >= CANCEL_THRESHOLD) {
      setShowCancelConfirm(true);
    } else {
      onCancel?.();
    }
  }, [answers, onCancel]);

  const handleEditStep = useCallback(
    (key) => {
      setEditingFromConfirm(true);
      goBack(key, true);
    },
    [goBack]
  );

  if (!intakeData) return null;

  // Effective objective: user's explicit pick (step 1) overrides Blot's brand-kit-based
  // recommendation. Downstream steps (historical filter, budget CPA math, confirm)
  // all read this same value so everything stays consistent with the user's choice.
  const effectiveObjective = answers.objective?.id || recommendedObjective;

  const STEP_QUESTIONS = {
    objective: "What's the goal of this campaign?",
    pixel: "Select a pixel",
    product_pick: "Which product do you want to advertise?",
    product_details: "Where should ads send people?",
    sub_niche: "Compliance check",
    budget: "Schedule & budget",
    brand_economics: "Confirm your unit economics",
    historical_data: "Do you have past ad data for this product?",
    geo: "Where do you want to run ads?",
    customer_list: "Do you have an existing customer list?",
  };
  const currentQuestion = STEP_QUESTIONS[stepKey] || questionData?.question || "";
  const stepNumber = currentStep + 1;
  const totalSteps = steps.length - 1;

  if (drafting) {
    return (
      <div className="mt-3 rounded-xl border border-slate/20 overflow-hidden bg-paper">
        <AnimatePresence mode="wait">
          <motion.div
            key="drafting"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <IntakeDraftingState />
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div ref={blockRef} className="mt-3 rounded-xl border border-slate/20 overflow-hidden bg-paper">
      {/* Header */}
      <div className="flex items-start justify-between px-4 py-3 border-b border-slate/10">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            {!isConfirmStep && (
              <span className="text-[11px] text-slate/50">
                {stepNumber} of {totalSteps}
              </span>
            )}
            <span className="text-[14px] font-semibold text-ink">
              {isConfirmStep ? "Review your answers" : currentQuestion}
            </span>
          </div>
          {!isConfirmStep && STEP_TIPS[stepKey] && (
            <span className="text-[12px] leading-snug text-ink/60">
              {STEP_TIPS[stepKey]}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCancel}
          disabled={disabled}
          className={`p-1 rounded-md transition-colors ${disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-slate/10"}`}
          aria-label="Cancel intake"
        >
          <XMarkIcon className="w-4 h-4 text-slate/50" />
        </button>
      </div>

      {/* Cancel confirmation */}
      {showCancelConfirm && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-plum/5 border-b border-plum/15">
          <span className="text-[13px] text-ink/70">Cancel campaign setup?</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowCancelConfirm(false)}
              className="text-[12px] text-plum hover:text-plum/80 px-2 py-0.5 transition-colors">
              Keep going
            </button>
            <button type="button" onClick={onCancel}
              className="text-[12px] text-ink/40 hover:text-ink/60 font-medium px-2 py-0.5 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Content with slide transition */}
      <div className="px-4 py-3 relative overflow-visible">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={stepKey}
            initial={{ x: direction * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -60, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
          >
            {isConfirmStep ? (
              <IntakeConfirmCard
                answers={answers}
                onSubmit={handleSubmit}
                onEditStep={handleEditStep}
                onChatAbout={() => handleChatAbout("confirm")}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
                suggestedObjective={effectiveObjective}
                industryCategory={industryLabel}
                discoverySummary={suggestedAnswers?._discoverySummary}
              />
            ) : stepKey === "objective" ? (
              <IntakeObjectiveCard
                recommendedObjective={recommendedObjective}
                previousData={answers.objective}
                onSelect={(val) => handleSelect("objective", val)}
                onChatAbout={() => handleChatAbout("objective")}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
                disabled={disabled}
              />
            ) : stepKey === "pixel" ? (
              <IntakeMetaPixelCard
                previousData={answers.pixel}
                onSelect={(val) => handleSelect("pixel", val)}
                onSkip={() => handleSkip("pixel")}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("pixel")}
                disabled={disabled}
              />
            ) : stepKey === "product_pick" ? (
              <IntakeProductPickerCard
                onSelect={(val) => handleSelect("product_pick", val)}
                onChatAbout={() => handleChatAbout("product_pick")}
                disabled={disabled}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
                mentionedProductId={suggestedAnswers?._productHint}
                selectedProductId={answers.product_pick?.id}
              />
            ) : stepKey === "product_details" ? (
              <IntakeDestinationCard
                key={`destination-${answers.product_pick?.id || ""}-${answers.product_pick?.name || ""}`}
                products={answers.product_pick ? [answers.product_pick] : []}
                previousData={answers.product_details}
                draft={drafts.product_details}
                onSelect={(val) => handleSelect("product_details", val)}
                onDraftChange={(d) => setDrafts((prev) => ({ ...prev, product_details: d }))}
                onChatAbout={() => handleChatAbout("product_details")}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
              />
            ) : stepKey === "brand_economics" ? (
              <IntakeBrandEconomicsCard
                previousData={answers.brand_economics}
                onSelect={(val) => handleSelect("brand_economics", val)}
                onChatAbout={() => handleChatAbout("brand_economics")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : stepKey === "sub_niche" ? (
              <IntakeSubNicheCard
                industryLabel={industryLabel}
                previousData={answers.sub_niche}
                onSelect={(val) => handleSelect("sub_niche", val)}
                onChatAbout={() => handleChatAbout("sub_niche")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : stepKey === "historical_data" ? (
              <IntakeHistoricalDataCard
                previousData={answers.historical_data}
                onSelect={(val) => handleSelect("historical_data", val)}
                onSkip={() => handleSkip("historical_data")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
                suggestedObjective={effectiveObjective}
                prefetchedPhase={campaignFetch.phase}
                prefetchedCampaigns={campaignFetch.campaigns}
                onRefresh={fetchCampaigns}
              />
            ) : stepKey === "geo" ? (
              <IntakeGeoCard
                previousData={answers.geo}
                onSelect={(val) => handleSelect("geo", val)}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("geo")}
                disabled={disabled}
              />
            ) : stepKey === "customer_list" ? (
              <IntakeCustomerListCard
                previousData={answers.customer_list}
                geo={answers.geo}
                onSelect={(val) => handleSelect("customer_list", val)}
                onSkip={() => handleSkip("customer_list")}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("customer_list")}
                disabled={disabled}
              />
            ) : stepKey === "budget" ? (
              <BudgetImpactSimulator
                product={{
                  ...answers.product_pick,
                  // AOV / margin source-of-truth has moved to the brand_economics
                  // step (which lives AFTER budget). For the budget slider's
                  // profitability signal, fall back to brandKit defaults so the
                  // slider has reasonable numbers to compute against. The
                  // brand_economics step's values then override these in the
                  // confirm step + plan generation.
                  marginPercent: liveBusiness?.profit_margin_percent ?? null,
                  priceCents: liveBusiness?.aov_cents ?? null,
                }}
                objectiveKey={effectiveObjective}
                industryCategory={industryLabel}
                extractedBudget={answers.budget || suggestedAnswers?.budget || null}
                historicalData={answers.historical_data || null}
                onSelect={(val) => handleSelect("budget", val)}
                onChatAbout={handleChatAbout}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : (
              <IntakeQuestionCard
                question={currentQuestion}
                options={questionData?.options || []}
                selected={answers[stepKey]}
                onSelect={(val) => handleSelect(stepKey, val)}
                onChatAbout={() => handleChatAbout(stepKey)}
                onSkip={() => handleSkip(stepKey)}
                skippable={false}
                disabled={disabled}
                onNext={currentStep < steps.length - 2 ? advance : undefined}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

    </div>
  );
}
