"use client";

import PainPointsField from "./PainPointsField";
import UseCasesField from "./UseCasesField";
import BrandStoryField from "./BrandStoryField";
import PositioningNotesField from "./PositioningNotesField";
import RestrictedTopicsField from "./RestrictedTopicsField";
import BrandVoiceExamplesField from "./BrandVoiceExamplesField";

/**
 * Brand feedstock section — the 6 angle-feedstock fields the LLM
 * creative pipeline reads when generating ad copy + angles.
 *
 * In v1 era, structured customer_persona is partially backwards —
 * Advantage+ discovers buyers from creative response. Persona is
 * OUTPUT, not INPUT. So this panel captures FEEDSTOCK (raw context
 * the LLM reasons over) instead of forcing the user into a rigid
 * persona schema.
 *
 * Props: thin wrapper over useBrandKit's accessors + mutators.
 */
export default function BrandFeedstockSection({
  painPoints,
  useCases,
  brandStory,
  positioningNotes,
  restrictedTopics,
  brandVoiceExamples,
  onUpdatePainPoints,
  onUpdateUseCases,
  onUpdateBrandStory,
  onUpdatePositioningNotes,
  onUpdateRestrictedTopics,
  onUpdateBrandVoiceExamples,
}) {
  return (
    <div>
      <div className="mb-5">
        <h3 className="text-sm font-medium text-ink">Creative feedstock</h3>
        <p className="text-[12px] text-slate mt-1 leading-relaxed">
          Context Blot uses when writing ad angles + copy. Each field is independent — fill what you have, leave the rest. Better feedstock = sharper, more specific creative.
        </p>
      </div>

      <div className="space-y-7">
        <PainPointsField items={painPoints} onChange={onUpdatePainPoints} />
        <UseCasesField items={useCases} onChange={onUpdateUseCases} />
        <BrandStoryField value={brandStory} onChange={onUpdateBrandStory} />
        <PositioningNotesField value={positioningNotes} onChange={onUpdatePositioningNotes} />
        <BrandVoiceExamplesField items={brandVoiceExamples} onChange={onUpdateBrandVoiceExamples} />
        <RestrictedTopicsField items={restrictedTopics} onChange={onUpdateRestrictedTopics} />
      </div>
    </div>
  );
}
