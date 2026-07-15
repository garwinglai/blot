"use client";

import { useEffect, useState } from "react";
import { XMarkIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { contactLabel } from "./formSpec";

/**
 * Faithful replica of Meta's Instant Form as a lead actually sees it, stepped
 * screen by screen: [Welcome] → [Questions] → Prefill information → Privacy
 * review → Message for leads. Same copy, same layout, same bottom "N of M"
 * navigation Meta shows in Ads Manager — filled with THIS business's info
 * (name, logo, privacy link, thank-you copy) so the user previews exactly what
 * ships, no surprises at launch.
 */
export default function FormPreview({ spec, hasIntro = false, business = {} }) {
  const screens = buildScreens(spec, hasIntro);
  const [step, setStep] = useState(0);

  // Jump to the intro the moment it's added (so the user sees what they made),
  // and keep the step in range as screens appear/disappear.
  useEffect(() => {
    if (hasIntro && screens[0]?.key === "intro") setStep(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasIntro]);
  useEffect(() => {
    setStep((s) => Math.min(s, screens.length - 1));
  }, [screens.length]);

  const active = screens[step] || screens[0];
  const formCount = screens.filter((s) => s.key !== "thankyou").length;
  const progress =
    active.key === "thankyou"
      ? null
      : (screens.slice(0, step + 1).filter((s) => s.key !== "thankyou").length) / formCount;

  return (
    <div className="md:sticky md:top-0">
      <p className="text-[11px] text-slate/60 mb-2">What leads see</p>

      <div className="rounded-[1.75rem] border-[6px] border-coal/80 bg-[#EBEDF0] overflow-hidden shadow-md">
        {/* Header on the grey chrome — X always, back chevron once past screen 1 */}
        <div className="flex items-center justify-between px-3 h-9">
          {step > 0 ? (
            <button type="button" onClick={() => setStep((s) => s - 1)} aria-label="Back" className="text-coal/70">
              <ChevronLeftIcon className="w-4 h-4" />
            </button>
          ) : (
            <span className="w-4" />
          )}
          <XMarkIcon className="w-4 h-4 text-coal/70" />
        </div>

        {/* White form card floating on the grey chrome */}
        <div className="px-3 pb-3">
          <div className="rounded-lg bg-white shadow-sm px-3 py-3 min-h-[210px]">
            {renderScreen(active, spec, business)}
          </div>
        </div>

        {/* Action bar pinned to the phone bottom: progress + CTA */}
        <div className="bg-white border-t border-slate/10 px-3 py-2.5">
          {progress != null && (
            <div className="h-1 rounded-full bg-slate/15 mb-2.5 overflow-hidden">
              <div className="h-full rounded-full bg-[#367C2B]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          )}
          <div className="rounded-md bg-[#1877F2] text-white text-center text-[11px] font-semibold py-2">
            {active.cta}
          </div>
        </div>
      </div>

      {/* Meta's preview nav strip: which screen + step count + arrows */}
      <div className="flex items-center justify-between mt-2 px-1">
        <span className="text-[11px] font-medium text-slate">{active.label}</span>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate tabular-nums">{step + 1} of {screens.length}</span>
          <NavArrow dir="prev" disabled={step === 0} onClick={() => setStep((s) => s - 1)} />
          <NavArrow dir="next" disabled={step === screens.length - 1} onClick={() => setStep((s) => s + 1)} />
        </div>
      </div>
    </div>
  );
}

// The ordered screens a lead walks through, matching Meta's real flow. When an
// intro screen is added it leads as page 1 (making the flow 4 screens); custom
// questions get their own screen when present; prefill, privacy, and the
// thank-you message always ship.
function buildScreens(spec, hasIntro) {
  const customQs = (spec.customQuestions || []).filter((q) => q.label?.trim());
  const screens = [];
  if (hasIntro) screens.push({ key: "intro", label: "Intro", cta: "Continue" });
  if (customQs.length) screens.push({ key: "questions", label: "Questions", cta: "Continue", customQs });
  screens.push({ key: "prefill", label: "Prefill information", cta: "Continue" });
  screens.push({ key: "privacy", label: "Privacy review", cta: "Submit" });
  screens.push({ key: "thankyou", label: "Message for leads", cta: "Done" });
  return screens;
}

function renderScreen(screen, spec, business) {
  if (screen.key === "intro") return <IntroScreen spec={spec} />;
  if (screen.key === "questions") return <QuestionsScreen questions={screen.customQs} />;
  if (screen.key === "privacy") return <PrivacyScreen spec={spec} business={business} />;
  if (screen.key === "thankyou") return <ThankYouScreen spec={spec} business={business} />;
  return <PrefillScreen spec={spec} />;
}

function IntroScreen({ spec }) {
  return (
    <div className="text-left">
      <p className="text-[14px] font-semibold text-ink leading-snug">
        {spec.headline?.trim() || <span className="text-slate/40">Your headline</span>}
      </p>
      <p className="text-[11px] text-slate/70 leading-snug mt-1.5">
        {spec.description?.trim() || <span className="text-slate/40">A line of text shown under the headline.</span>}
      </p>
    </div>
  );
}

function QuestionsScreen({ questions }) {
  return (
    <div className="text-left space-y-3">
      {questions.map((q, i) => (
        <AnswerField key={i} label={q.label} />
      ))}
    </div>
  );
}

// Meta's prefill screen: "Contact information" + the info dot, then the contact
// fields it auto-fills from the lead's profile.
function PrefillScreen({ spec }) {
  return (
    <div className="text-left">
      <div className="flex items-center gap-1.5">
        <p className="text-[14px] font-semibold text-ink">Contact information</p>
        <InfoDot />
      </div>
      <p className="text-[11px] text-ink/80 mt-1 mb-3">Confirm the details you&apos;d like to share with us:</p>
      <div className="space-y-3">
        {(spec.standardFields || []).map((f) => (
          <AnswerField key={f} label={contactLabel(f)} />
        ))}
      </div>
    </div>
  );
}

// Meta's exact privacy copy, with the business name and the user's own privacy
// link dropped in. The Facebook Data Policy line is fixed; "Privacy Policy" is
// the business's link (a placeholder note when it's still missing).
function PrivacyScreen({ spec, business }) {
  const name = business?.name || "this business";
  const hasLink = Boolean(spec.privacyPolicyUrl?.trim());
  return (
    <div className="text-left">
      <p className="text-[13px] font-semibold text-ink mb-2">Privacy policy</p>
      <p className="text-[11px] text-slate/70 leading-relaxed">
        By clicking Submit, you agree to send your info to {name} who agrees to use it according to their
        privacy policy. Facebook will also use it subject to our Data Policy, including to auto-fill forms for ads.
      </p>
      <p className="text-[11px] font-semibold text-[#1877F2] mt-2.5">View Facebook Data Policy.</p>
      {hasLink ? (
        <p className="text-[11px] font-semibold text-[#1877F2]">Privacy Policy</p>
      ) : (
        <p className="text-[11px] text-red-500">Add your privacy policy link</p>
      )}
    </div>
  );
}

// The confirmation screen: page avatar + name, the thank-you copy, and Meta's
// fixed "you successfully submitted" note.
function ThankYouScreen({ spec, business }) {
  const name = business?.name || "Your business";
  return (
    <div className="text-center">
      <div className="flex justify-center -mt-8 mb-1.5">
        {business?.avatarUrl ? (
          // The logo sits INSIDE a circular white puck (not masked by it): the
          // image itself is never rounded, so a square logo's corners aren't
          // clipped. p-2 keeps even a full-bleed square fully within the circle,
          // and object-contain fits any aspect ratio without cropping.
          <div className="w-12 h-12 rounded-full bg-white ring-4 ring-white flex items-center justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={business.avatarUrl} alt="" className="max-w-full max-h-full object-contain" />
          </div>
        ) : (
          <div className="w-12 h-12 rounded-full bg-slate/15 ring-4 ring-white flex items-center justify-center text-[13px] font-semibold text-slate">
            {name.charAt(0).toUpperCase()}
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate/60">{name}</p>
      <p className="text-[13px] font-semibold text-ink mt-1">{spec.thankYouTitle?.trim() || "Thanks — we got it."}</p>
      <p className="text-[11px] text-ink/80 mt-1">{spec.thankYouBody?.trim() || "We'll be in touch shortly."}</p>
      <div className="border-t border-slate/15 my-3" />
      <p className="text-[10px] text-slate/60 flex items-center justify-center gap-1">
        <InfoDot small /> You successfully submitted your responses.
      </p>
    </div>
  );
}

function AnswerField({ label }) {
  return (
    <div>
      <p className="text-[10px] text-slate/55 mb-1">{label}</p>
      <p className="text-[12px] text-slate/40">Enter your answer.</p>
      <div className="border-b border-slate/25 mt-1" />
    </div>
  );
}

function InfoDot({ small = false }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-coal text-white italic ${
        small ? "w-3 h-3 text-[7px]" : "w-3.5 h-3.5 text-[8px]"
      }`}
    >
      i
    </span>
  );
}

function NavArrow({ dir, disabled, onClick }) {
  const Icon = dir === "prev" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={dir === "prev" ? "Previous screen" : "Next screen"}
      className="w-6 h-6 flex items-center justify-center rounded border border-slate/25 text-coal/70 disabled:opacity-30 hover:bg-slate/5 transition-colors"
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
}
