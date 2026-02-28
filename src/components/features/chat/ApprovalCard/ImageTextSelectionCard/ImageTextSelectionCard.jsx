"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/Button";
import wireframesConfig from "@/data/adWireframes.json";
import { getLayoutDisplayName } from "@/lib/layout/resolveTemplate";
import { LAYOUT_ASPECT_TABS } from "@/components/features/chat/ChatInput/mentions/MentionSearchModal/constants";
import { PLACEMENT_BY_ELEMENT } from "@/playbooks/creativePlacementPlaybook";
import LayoutFeedPreview from "./LayoutFeedPreview";

const MAX_WORDS_HOOK = PLACEMENT_BY_ELEMENT?.hooks?.max_words_on_image ?? 7;
const MAX_CHARS_HEADLINE = PLACEMENT_BY_ELEMENT?.headlines?.max_chars ?? 40;

function truncateToWords(text, n) {
  if (!text) return "";
  const words = String(text).trim().split(/\s+/).slice(0, n);
  return words.join(" ");
}

function truncateToChars(text, n) {
  if (!text) return "";
  return String(text).slice(0, n);
}

const ALL_LAYOUT_OPTIONS = (wireframesConfig?.templates || []).map((t) => ({
  id: t.id,
  label: getLayoutDisplayName(t),
  type: "layout",
  aspectRatio: t.aspectRatio,
  layoutType: t.layoutType,
  slots: t.slots || [],
}));

export default function ImageTextSelectionCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const payload = pendingAction?.payload || {};
  const summary = payload.creative_batch_summary;
  const draftId = payload.draft_id;
  const experimentId = payload.experiment_id;

  const hooks = summary?.hooks || [];
  const headlines = summary?.headlines || [];
  const defaultHook = truncateToWords(hooks[0] || headlines[0] || "", MAX_WORDS_HOOK);
  const defaultHeadline = truncateToChars(headlines[0] || hooks[0] || "", MAX_CHARS_HEADLINE);

  const [aspectRatio, setAspectRatio] = useState("4:5");
  const [hookOnImage, setHookOnImage] = useState(defaultHook);
  const [headlineOnImage, setHeadlineOnImage] = useState(defaultHeadline);

  const layoutOptionsForAspect = useMemo(
    () => ALL_LAYOUT_OPTIONS.filter((l) => l.aspectRatio === aspectRatio),
    [aspectRatio]
  );

  const defaultLayoutId = layoutOptionsForAspect[0]?.id ?? "p45_topText_bottomImage";
  const [layoutId, setLayoutId] = useState(defaultLayoutId);

  const currentLayoutValid = layoutOptionsForAspect.some((l) => l.id === layoutId);
  const effectiveLayoutId = currentLayoutValid ? layoutId : defaultLayoutId;

  const handleAspectChange = (key) => {
    setAspectRatio(key);
    const nextLayouts = ALL_LAYOUT_OPTIONS.filter((l) => l.aspectRatio === key);
    setLayoutId(nextLayouts[0]?.id ?? layoutId);
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const hookWords = String(hookOnImage || "").trim().split(/\s+/).filter(Boolean).length;
  const headlineLen = String(headlineOnImage || "").length;
  const hookValid = hookWords <= MAX_WORDS_HOOK;
  const headlineValid = headlineLen <= MAX_CHARS_HEADLINE;

  const handleApprove = async () => {
    if (!experimentId || !draftId) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/creative-batch/complete-image-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          experiment_id: experimentId,
          draft_id: draftId,
          layout_id: effectiveLayoutId,
          hook_on_image: hookOnImage.trim() || null,
          headline_on_image: headlineOnImage.trim() || null,
          creative_batch_summary: payload.creative_batch_summary,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to save");
        return;
      }
      if (json.final_review_pending) onSuccess?.(json.final_review_pending);
    } catch (err) {
      setError(err.message || "Failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-slate/20 bg-slate/5 overflow-hidden">
      <div className="px-3 py-2.5">
        <div className="flex gap-4 max-h-72">
          <div className="flex-1 min-w-0 space-y-3 text-xs">
            <p className="text-slate/80">
              Short hook (≤{MAX_WORDS_HOOK} words) and headline (≤{MAX_CHARS_HEADLINE} chars) on image.
            </p>
            <div>
              <label className="block font-medium text-slate/80 text-[10px] uppercase mb-1">Hook on image</label>
              <input
                type="text"
                value={hookOnImage}
                onChange={(e) => setHookOnImage(e.target.value)}
                placeholder="e.g. Wake up clearer"
                className={`w-full px-2 py-1.5 rounded border text-[11px] ${hookValid ? "border-slate/20" : "border-apricot"}`}
              />
              <p className="text-[10px] text-slate/60 mt-0.5">{hookWords}/{MAX_WORDS_HOOK} words</p>
            </div>
            <div>
              <label className="block font-medium text-slate/80 text-[10px] uppercase mb-1">Headline on image</label>
              <input
                type="text"
                value={headlineOnImage}
                onChange={(e) => setHeadlineOnImage(e.target.value)}
                placeholder="e.g. Glowing skin in 14 days"
                className={`w-full px-2 py-1.5 rounded border text-[11px] ${headlineValid ? "border-slate/20" : "border-apricot"}`}
              />
              <p className="text-[10px] text-slate/60 mt-0.5">{headlineLen}/{MAX_CHARS_HEADLINE} chars</p>
            </div>
            <div>
              <label className="block font-medium text-slate/80 text-[10px] uppercase mb-1">Aspect ratio</label>
              <div className="flex gap-1">
                {LAYOUT_ASPECT_TABS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => handleAspectChange(tab.key)}
                    className={`px-2 py-1 text-[10px] font-medium rounded border transition-colors ${
                      aspectRatio === tab.key
                        ? "border-slate/40 bg-slate/20 text-ink"
                        : "border-slate/20 text-slate hover:border-slate/30"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate/80 text-[10px] uppercase mb-1">Layout</label>
              <select
                value={effectiveLayoutId}
                onChange={(e) => setLayoutId(e.target.value)}
                className="w-full px-2 py-1.5 rounded border border-slate/20 text-[11px]"
              >
                {layoutOptionsForAspect.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>
          <LayoutFeedPreview
            layoutId={effectiveLayoutId}
            hookOnImage={hookOnImage}
            headlineOnImage={headlineOnImage}
          />
        </div>
      </div>
      <div className="px-3 py-2 flex justify-between items-center gap-2 border-t border-slate/15 bg-slate/5">
        <Button variant="ghost" size="sm" className="!px-2 !py-1 !text-xs" onClick={onReject} disabled={isSubmitting}>
          Reject
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={handleApprove}
          loading={isSubmitting}
          disabled={isSubmitting || !hookValid || !headlineValid}
        >
          Go to review
        </Button>
      </div>
      {error && <p className="px-3 pb-2 text-[11px] text-apricot">{error}</p>}
    </div>
  );
}
