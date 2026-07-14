"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { CONTACT_FIELDS, isPrivacyValid } from "./formSpec";
import CustomQuestions from "./CustomQuestions";

const inputCls =
  "w-full text-[13px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30";
const labelCls = "block text-[12px] font-medium text-ink mb-1.5";

/** Left column of the editor — every field the user configures. */
export default function FormConfigColumn({ spec, patch, hasIntro, onAddIntro, onRemoveIntro }) {
  function toggleField(key) {
    const has = spec.standardFields.includes(key);
    const next = has
      ? spec.standardFields.filter((f) => f !== key)
      : [...spec.standardFields, key];
    patch({ standardFields: next.length ? next : ["email"] });
  }

  return (
    <div className="space-y-5">
      {/* Intro screen: off by default (a lean form goes straight to the fields).
          "Add intro screen" reveals the headline + body; "Remove" clears them. */}
      {hasIntro ? (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className={`${labelCls} mb-0`}>Intro screen</label>
            <button type="button" onClick={onRemoveIntro}
              className="text-[11px] text-slate/60 hover:text-red-500 transition-colors">
              Remove
            </button>
          </div>
          <input className={`${inputCls} mb-2`} value={spec.headline} placeholder="Headline — e.g. Get your free quote"
            autoFocus onChange={(e) => patch({ headline: e.target.value })} />
          <textarea className={`${inputCls} resize-none`} rows={2} value={spec.description}
            placeholder="A line of text shown under the headline"
            onChange={(e) => patch({ description: e.target.value })} />
          <p className="text-[11px] text-slate/60 mt-1.5">
            A welcome screen before the questions. Meta needs both a headline and text.
          </p>
        </div>
      ) : (
        <div>
          <button type="button" onClick={onAddIntro}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors">
            <PlusIcon className="w-4 h-4" /> Add intro screen
          </button>
          <p className="text-[11px] text-slate/60 mt-1">
            Optional welcome screen before the questions. Most forms skip it and let the ad do the framing.
          </p>
        </div>
      )}

      <div>
        <span className={labelCls}>What you collect</span>
        <div className="space-y-2">
          {CONTACT_FIELDS.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-[13px] text-ink cursor-pointer">
              <input type="checkbox" checked={spec.standardFields.includes(f.key)}
                onChange={() => toggleField(f.key)}
                className="rounded border-slate/40 text-plum focus:ring-plum/30" />
              {f.label}
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate/60 mt-1.5">Meta prefills these from the lead's profile, so they convert best.</p>
      </div>

      <CustomQuestions questions={spec.customQuestions} onChange={(q) => patch({ customQuestions: q })} />

      <div>
        <label className={labelCls}>
          Privacy policy link <span className="text-red-500">*</span>
        </label>
        <input className={inputCls} type="url" value={spec.privacyPolicyUrl}
          placeholder="https://yoursite.com/privacy"
          onChange={(e) => patch({ privacyPolicyUrl: e.target.value })} />
        <p className="text-[11px] text-slate/60 mt-1.5">
          {isPrivacyValid(spec)
            ? "Leads must accept this before they submit. Required by Meta."
            : "Meta won't run a lead form without one. Link the privacy page on your site."}
        </p>
      </div>

      <div>
        <label className={labelCls}>Thank-you message <span className="text-slate/50 font-normal">(optional)</span></label>
        <input className={`${inputCls} mb-2`} value={spec.thankYouTitle} placeholder="Thanks — we got it."
          onChange={(e) => patch({ thankYouTitle: e.target.value })} />
        <input className={inputCls} value={spec.thankYouBody} placeholder="We'll be in touch shortly."
          onChange={(e) => patch({ thankYouBody: e.target.value })} />
      </div>
    </div>
  );
}
