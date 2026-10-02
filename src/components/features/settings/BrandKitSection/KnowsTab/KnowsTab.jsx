"use client";

import { useState } from "react";
import { useBusinessFacts } from "@/hooks";
import { SkeletonRows } from "@/components/ui";
import { isFactKindLocked, isFactLocked } from "@/lib/brand/lockedFields";
import { FACT_GROUPS, OFF_LIMITS_GROUP, WORDS_GROUP } from "./factKinds";
import FactGroup from "./FactGroup";
import RuleGroup from "./RuleGroup";
import OffLimitsDrawer from "./OffLimitsDrawer";
import WordsDrawer from "./WordsDrawer";
import { saveRule, removeRule, saveWords, removeWord } from "./ruleLists";
import { lockPropsFor } from "../../../brand/LockToggle";
import KnowsNav from "./KnowsNav";
import FactDrawer from "./FactDrawer";
import ReadingNote from "./ReadingNote";

/**
 * Brand Kit → Business Context: true things about the business, each from their site or from them.
 *
 * ⚠️ MATERIAL, NOT COPY. The ad step builds ideas from these and is told never to quote them, so
 * this is a list to correct, not a form to fill in (owner call 2026-10-01).
 *
 * Locks ride the brand kit's own (branding.locked_fields): a section's lock keeps every fact in
 * it through a re-analyze, a row's lock keeps that one.
 *
 * Off-limits and Words to avoid close the list. They live on the brand kit (restricted_topics,
 * words_to_avoid), not business_facts, because they are rules every ad obeys rather than
 * material to build from.
 */
const NAV_GROUPS = [...FACT_GROUPS, OFF_LIMITS_GROUP, WORDS_GROUP];

export default function KnowsTab({ brandKit }) {
  const { facts, status, hasSite, loading, startRead, addFact, editFact, removeFact } = useBusinessFacts();
  const [drawer, setDrawer] = useState(null);
  const [ruleDrawer, setRuleDrawer] = useState(null);
  const [wordsDrawer, setWordsDrawer] = useState(null);
  if (loading) return <SkeletonRows rows={5} thumb={false} label="Loading business context" />;

  const byKind = Object.fromEntries(FACT_GROUPS.map((g) => [g.kind, facts.filter((f) => f.kind === g.kind)]));
  const rules = brandKit?.restrictedTopics || [];
  const words = brandKit?.wordsToAvoid || [];
  const counts = { ...Object.fromEntries(FACT_GROUPS.map((g) => [g.kind, byKind[g.kind].length])), off_limits: rules.length, words_to_avoid: words.length };
  const locks = brandKit?.lockedFields;
  const lock = typeof brandKit?.toggleFactLock === "function" ? {
    isSectionLocked: (kind) => isFactKindLocked(locks, kind),
    isRowLocked: (fact) => isFactLocked(locks, fact),
    toggleSection: brandKit.toggleFactKindLock,
    toggleRow: brandKit.toggleFactLock,
  } : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate">What Blot builds your ads from. Fix anything that is wrong, remove anything that is not true.</p>
      <ReadingNote status={status} hasSite={hasSite} count={facts.length} onRetry={startRead} />
      <div className="flex flex-col gap-4 @min-[600px]:flex-row @min-[600px]:gap-5">
        <KnowsNav groups={NAV_GROUPS} counts={counts} />
        <div className="flex-1 min-w-0 space-y-7">
          {FACT_GROUPS.map((g) => (
            <FactGroup key={g.kind} group={g} facts={byKind[g.kind]} lock={lock} onOpen={setDrawer} onRemove={removeFact} />
          ))}
          {brandKit?.updateRestrictedTopics && (
            <RuleGroup
              group={OFF_LIMITS_GROUP}
              rows={rules.map((it) => ({ key: it.topic, text: it.topic, detail: it.reason, item: it }))}
              onOpen={setRuleDrawer}
              onRemove={(topic) => brandKit.updateRestrictedTopics(removeRule(rules, topic))}
            />
          )}
          {brandKit?.updateWordsToAvoid && (
            <RuleGroup
              group={WORDS_GROUP}
              rows={words.map((w) => ({ key: w, text: w, item: w }))}
              lock={lockPropsFor(brandKit, "words_to_avoid", "Words to Avoid")}
              onOpen={setWordsDrawer}
              onRemove={(w) => brandKit.updateWordsToAvoid(removeWord(words, w))}
            />
          )}
        </div>
      </div>
      <FactDrawer open={drawer} onAdd={addFact} onEdit={editFact} onClose={() => setDrawer(null)} />
      <WordsDrawer open={wordsDrawer} onSave={(next, prev) => brandKit.updateWordsToAvoid(saveWords(words, next, prev))} onClose={() => setWordsDrawer(null)} />
      <OffLimitsDrawer open={ruleDrawer} onSave={(next, prev) => brandKit.updateRestrictedTopics(saveRule(rules, next, prev))} onClose={() => setRuleDrawer(null)} />
    </div>
  );
}
