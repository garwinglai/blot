"use client";

import { useState } from "react";
import {
  FeedAdPreview,
  StoriesAdPreview,
  ReelsAdPreview,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/PlacementPreviews";

/**
 * Visual testing page for placement preview components (Phase 5A).
 *
 * Use this to validate UI fidelity against Meta's real placements
 * before moving to 5B (cohort state machine). Toggle scenarios via
 * the top controls.
 */

const SCENARIOS = {
  full: {
    label: "Fully populated",
    asset: {
      url: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80",
      mime_type: "image/jpeg",
    },
    brand: { name: "Acme Skincare", domain: "acmeskincare.com" },
    copy: {
      primary_text:
        "Sensitive skin? Our fragrance-free Hydrating Serum was made for you. Calms in seconds.",
      headline: "Calm sensitive skin in 7 days",
      description: "Risk-free 30-day guarantee · Free shipping",
    },
    cta: "SHOP_NOW",
  },
  short: {
    label: "Short copy",
    asset: {
      url: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80",
      mime_type: "image/jpeg",
    },
    brand: { name: "Acme", domain: "acme.com" },
    copy: { primary_text: "Calm sensitive skin.", headline: "Made for you" },
    cta: "LEARN_MORE",
  },
  long: {
    label: "Long copy (truncation)",
    asset: {
      url: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80",
      mime_type: "image/jpeg",
    },
    brand: { name: "Acme Skincare Co.", domain: "acmeskincare.com" },
    copy: {
      primary_text:
        "Sensitive skin? Tried everything? Our fragrance-free Hydrating Serum was made for you. Backed by dermatologists, 4.8 stars from 12,000 reviews, free of all the stuff that makes redness flare. Try it risk-free for 30 days — if it doesn't calm your skin, we'll refund every penny. No questions, no hoops.",
      headline: "The serum sensitive-skin reviewers won't stop talking about",
      description:
        "Fragrance-free · 30-day risk-free guarantee · Free shipping · 4.8 stars from 12,000 reviews",
    },
    cta: "GET_OFFER",
  },
  noAsset: {
    label: "Missing asset",
    asset: null,
    brand: { name: "Acme Skincare", domain: "acmeskincare.com" },
    copy: {
      primary_text: "Sensitive skin? Our serum was made for you.",
      headline: "Calm sensitive skin",
      description: "Risk-free 30-day guarantee",
    },
    cta: "SHOP_NOW",
  },
};

export default function CreativePreviewsTestPage() {
  const [scenarioKey, setScenarioKey] = useState("full");
  const [feedRatio, setFeedRatio] = useState("1/1");
  const [cta, setCta] = useState("SHOP_NOW");

  const scenario = SCENARIOS[scenarioKey];
  const previewProps = { ...scenario, cta };

  return (
    <div className="min-h-screen bg-paper text-ink p-8">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-2xl font-semibold mb-2">Placement preview test page</h1>
        <p className="text-slate text-sm mb-6">
          Visual review for Phase 5A. Toggle scenarios + CTAs to validate
          fidelity, truncation, and empty states.
        </p>

        {/* Controls */}
        <div className="bg-white rounded-xl border border-slate/15 p-4 mb-8 flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs font-medium text-slate mb-1">Scenario</p>
            <div className="flex gap-1">
              {Object.entries(SCENARIOS).map(([key, s]) => (
                <button
                  key={key}
                  onClick={() => setScenarioKey(key)}
                  className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                    scenarioKey === key
                      ? "bg-plum text-on-plum border-plum"
                      : "bg-white text-ink border-slate/25 hover:border-slate"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate mb-1">Feed aspect</p>
            <div className="flex gap-1">
              {["1/1", "4/5"].map((ar) => (
                <button
                  key={ar}
                  onClick={() => setFeedRatio(ar)}
                  className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                    feedRatio === ar
                      ? "bg-plum text-on-plum border-plum"
                      : "bg-white text-ink border-slate/25 hover:border-slate"
                  }`}
                >
                  {ar}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate mb-1">CTA</p>
            <select
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              className="px-2 py-1.5 text-xs rounded-md border border-slate/25 bg-white"
            >
              {["SHOP_NOW", "LEARN_MORE", "SIGN_UP", "GET_OFFER", "ORDER_NOW", "SUBSCRIBE", "DOWNLOAD"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Previews */}
        <div className="grid grid-cols-3 gap-8 items-start">
          <PreviewColumn label={`Feed (${feedRatio})`}>
            <FeedAdPreview {...previewProps} aspectRatio={feedRatio} />
          </PreviewColumn>
          <PreviewColumn label="Stories (9:16)">
            <StoriesAdPreview {...previewProps} />
          </PreviewColumn>
          <PreviewColumn label="Reels (9:16)">
            <ReelsAdPreview {...previewProps} />
          </PreviewColumn>
        </div>

        {/* Notes */}
        <div className="mt-12 bg-white rounded-xl border border-slate/15 p-5 text-sm text-ink/80 leading-relaxed">
          <p className="font-semibold text-ink mb-2">What to check</p>
          <ul className="list-disc pl-5 space-y-1 text-slate">
            <li>Truncation behavior on long primary text + headline (use "Long copy" scenario)</li>
            <li>Empty state placeholder when asset missing</li>
            <li>CTA button label flows through correctly for every value</li>
            <li>Header layout when brand name is long</li>
            <li>Mobile dimensions feel right (these are not 1:1 device size — they're scaled-down previews)</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function PreviewColumn({ label, children }) {
  return (
    <div className="flex flex-col items-center">
      <p className="text-xs font-medium text-slate uppercase tracking-wide mb-3">{label}</p>
      {children}
    </div>
  );
}
