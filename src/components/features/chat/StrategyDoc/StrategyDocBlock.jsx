"use client";

import { useMemo } from "react";
import { parseDocBlock } from "./docBlock";
import SectionLabel from "./SectionLabel";
import NumberRun from "./NumberRun";
import CostBars from "./CostBars";
import AdBriefs from "./AdBriefs";
import WhenList from "./WhenList";
import PickList from "./PickList";
import Matchup from "./Matchup";

const KINDS = { label: SectionLabel, runs: NumberRun, bars: CostBars, ads: AdBriefs, when: WhenList, pick: PickList, matchup: Matchup };

/**
 * One section of a strategy document, drawn from the data the server put in its fenced
 * block. Nothing shows until the block has fully arrived, so half a block never flashes
 * as raw text.
 */
export default function StrategyDocBlock({ kind, raw, stale = false }) {
  const data = useMemo(() => parseDocBlock(raw), [raw]);
  const Block = KINDS[kind];
  if (!Block || !data) return null;
  return <Block {...data} stale={stale} />;
}
