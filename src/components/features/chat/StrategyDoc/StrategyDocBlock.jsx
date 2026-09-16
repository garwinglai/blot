"use client";

import { useMemo } from "react";
import { parseDocBlock } from "./docBlock";
import StatCards from "./StatCards";
import CostBars from "./CostBars";
import FactRows from "./FactRows";
import AdCards from "./AdCards";
import WatchTimeline from "./WatchTimeline";

const KINDS = { stats: StatCards, bars: CostBars, facts: FactRows, ads: AdCards, timeline: WatchTimeline };

/**
 * One section of a strategy document, drawn from the data the server put in its fenced
 * block. Nothing shows until the block has fully arrived, so half a block never flashes
 * as raw text.
 */
export default function StrategyDocBlock({ kind, raw }) {
  const data = useMemo(() => parseDocBlock(raw), [raw]);
  const Block = KINDS[kind];
  if (!Block || !data) return null;
  return <Block {...data} />;
}
