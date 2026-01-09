"use client";

import WordsToAvoid from "./WordsToAvoid";

export default function MessagingSection({ wordsToAvoid, onUpdateWordsToAvoid }) {
  return <WordsToAvoid words={wordsToAvoid} onChange={onUpdateWordsToAvoid} />;
}
