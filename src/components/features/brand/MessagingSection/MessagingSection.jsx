"use client";

import WordsToAvoid from "./WordsToAvoid";

export default function MessagingSection({ wordsToAvoid, onUpdateWordsToAvoid, action = null }) {
  return <WordsToAvoid words={wordsToAvoid} onChange={onUpdateWordsToAvoid} action={action} />;
}
