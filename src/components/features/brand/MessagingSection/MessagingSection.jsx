"use client";

import TaglineInput from "./TaglineInput";
import ValuePropsList from "./ValuePropsList";
import WordsToAvoid from "./WordsToAvoid";

export default function MessagingSection({
  tagline,
  valueProps,
  wordsToAvoid,
  onUpdateTagline,
  onUpdateValueProps,
  onUpdateWordsToAvoid,
}) {
  return (
    <div className="space-y-6">
      <TaglineInput value={tagline} onChange={onUpdateTagline} />
      <ValuePropsList values={valueProps} onChange={onUpdateValueProps} />
      <WordsToAvoid words={wordsToAvoid} onChange={onUpdateWordsToAvoid} />
    </div>
  );
}
