"use client";

import { useState } from "react";
import {
  ShoppingBagIcon,
  MegaphoneIcon,
  PaintBrushIcon,
  CubeIcon,
  UserGroupIcon,
  CalculatorIcon,
  ChatBubbleLeftRightIcon,
  ChevronRightIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

// Each panel routes to a workspace panel + optional panelData payload.
// `panelData` is forwarded as the `data` arg to openPanel(panel, data).
const PANEL_META = {
  shopify: { label: "Connect Shopify", icon: ShoppingBagIcon, panel: "settings", panelData: { hint: "integrations" } },
  meta: { label: "Connect Meta", icon: MegaphoneIcon, panel: "settings", panelData: { hint: "integrations" } },
  brand_kit: { label: "Edit brand kit", icon: PaintBrushIcon, panel: "brandkit", panelData: { tab: "brand" } },
  products: { label: "Update products", icon: CubeIcon, panel: "products", panelData: {} },
  customers: { label: "Customer lists", icon: UserGroupIcon, panel: "defaults", panelData: { section: "audience" } },
  business_economics: { label: "Average order value & margin", icon: CalculatorIcon, panel: "brandkit", panelData: { tab: "industry" } },
};

/**
 * Stepper card the strategist surfaces when missing data lives behind one or
 * more panels.
 *
 * State machine:
 *   - Step view: showing one step at a time, can navigate back/forward
 *   - Completed view: all answered, "Ready when you are" + summary chips
 *   - Reviewing: all answered but user clicked "Review" to navigate back —
 *     same UI as step view, but with a "Done reviewing" footer
 *
 * Selections persist while the card is mounted. Switching answers (panel ↔
 * chat) is allowed at any point. Forward nav allowed even before answering;
 * users can skip ahead and come back.
 */
export default function PanelRequestCard({ panels = [], fields_needed = [], why, allow_chat_fallback = true }) {
  const { openPanel } = useWorkspace();
  const total = panels.length;
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [reviewing, setReviewing] = useState(false);

  if (!total) return null;

  const allAnswered = Object.keys(answers).length >= total;
  const showCompletion = allAnswered && !reviewing;
  const goBack = () => setCurrentStep((s) => Math.max(0, s - 1));
  const goForward = () => setCurrentStep((s) => Math.min(total - 1, s + 1));

  const recordAnswer = (kind, panelKey) => {
    setAnswers((prev) => ({ ...prev, [currentStep]: kind }));
    if (kind === "panel" && panelKey) {
      const meta = PANEL_META[panelKey];
      if (meta) openPanel(meta.panel, meta.panelData || {});
    }
    // Auto-advance when not reviewing and there's a next step.
    if (!reviewing && currentStep < total - 1) goForward();
  };

  // ── Completion view ──────────────────────────────────────────────────
  if (showCompletion) {
    return (
      <div className="mt-3 rounded-xl border border-plum/25 bg-plum/5 p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-plum/15 text-plum">
            <CheckCircleIcon className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <p className="text-sm font-semibold text-ink">Ready when you are</p>
            <p className="mt-1 text-[12.5px] leading-snug text-slate/75">
              Reply with what you added or any other context, and I'll pick up from there.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {panels.map((p, i) => {
                const meta = PANEL_META[p];
                const ans = answers[i];
                return (
                  <span
                    key={p}
                    className="rounded-md border border-plum/15 bg-white px-2 py-0.5 text-[11px] font-medium text-plum/80"
                  >
                    {meta?.label || p}: {ans === "panel" ? "opened" : "in chat"}
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => { setReviewing(true); setCurrentStep(0); }}
              className="mt-3 text-[11px] font-medium text-plum hover:underline"
            >
              Review or change my answers
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Step view (also used in review mode) ─────────────────────────────
  const panelKey = panels[currentStep];
  const meta = PANEL_META[panelKey];
  if (!meta) return null;
  const Icon = meta.icon;
  const previousAnswer = answers[currentStep];
  const canGoBack = currentStep > 0;
  const canGoForward = currentStep < total - 1;

  return (
    <div className="mt-3 rounded-xl border border-plum/25 bg-plum/5 p-4 shadow-sm">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {canGoBack ? (
            <button
              type="button"
              onClick={goBack}
              className="flex h-6 w-6 items-center justify-center rounded-md text-plum/70 hover:bg-plum/10 hover:text-plum"
              aria-label="Previous step"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <span className="text-[11px] font-medium uppercase tracking-wide text-plum/70">
            {reviewing ? "Reviewing" : "Step"} {currentStep + 1} of {total}
          </span>
        </div>
        <div className="flex gap-1">
          {panels.map((_, i) => {
            const filled = answers[i] != null;
            const active = i === currentStep;
            return (
              <button
                type="button"
                key={i}
                onClick={() => setCurrentStep(i)}
                aria-label={`Go to step ${i + 1}`}
                className={[
                  "h-1.5 w-4 rounded-full transition-colors hover:opacity-80",
                  active ? "bg-plum" : filled ? "bg-plum/50" : "bg-plum/15",
                ].join(" ")}
              />
            );
          })}
        </div>
      </header>

      <p className="text-sm font-semibold text-ink">{meta.label}</p>
      {currentStep === 0 && why ? (
        <p className="mt-1 text-[12.5px] leading-snug text-slate/75">{why}</p>
      ) : null}
      {currentStep === 0 && fields_needed?.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-plum/70">
            Missing
          </span>
          {fields_needed.map((f, i) => (
            <span
              key={i}
              className="rounded-md border border-plum/20 bg-white px-2 py-0.5 text-[11px] font-medium text-plum"
            >
              {f}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => recordAnswer("panel", panelKey)}
          className={[
            "group flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
            previousAnswer === "panel"
              ? "border-plum/45 bg-plum/10"
              : "border-plum/15 bg-white hover:border-plum/40 hover:bg-plum/5",
          ].join(" ")}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-plum/10 text-plum">
            <Icon className="h-4 w-4" />
          </span>
          <span className="flex-1 text-sm font-medium text-ink">Open {meta.label}</span>
          {previousAnswer === "panel" ? (
            <CheckCircleIcon className="h-4 w-4 text-plum" />
          ) : (
            <ChevronRightIcon className="h-4 w-4 text-plum/55 transition-transform group-hover:translate-x-0.5" />
          )}
        </button>

        {allow_chat_fallback ? (
          <button
            type="button"
            onClick={() => recordAnswer("chat", null)}
            className={[
              "group flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
              previousAnswer === "chat"
                ? "border-slate/30 bg-slate/10"
                : "border-slate/15 bg-white hover:border-slate/30 hover:bg-slate/5",
            ].join(" ")}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate/10 text-slate/70">
              <ChatBubbleLeftRightIcon className="h-4 w-4" />
            </span>
            <span className="flex-1 text-sm font-medium text-ink">I'll answer in chat</span>
            {previousAnswer === "chat" ? <CheckCircleIcon className="h-4 w-4 text-slate/60" /> : null}
          </button>
        ) : null}
      </div>

      <footer className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-3 text-[11px] font-medium">
          {canGoForward ? (
            <button
              type="button"
              onClick={goForward}
              className="flex items-center gap-1 text-plum hover:underline"
            >
              Next question <ArrowRightIcon className="h-3 w-3" />
            </button>
          ) : null}
        </div>
        {reviewing && allAnswered ? (
          <button
            type="button"
            onClick={() => setReviewing(false)}
            className="text-[11px] font-medium text-plum hover:underline"
          >
            Done reviewing
          </button>
        ) : null}
      </footer>
    </div>
  );
}
