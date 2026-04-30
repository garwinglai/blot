"use client";

import { Suspense, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FIXTURES, FIXTURE_LABELS } from "./fixtures";
import Toolbar from "./components/Toolbar";
import LayoutNarrative from "./components/LayoutNarrative";
import LayoutCockpit from "./components/LayoutCockpit";
import LayoutCards from "./components/LayoutCards";
import LayoutEditorial from "./components/LayoutEditorial";

const LAYOUTS = {
  narrative: LayoutNarrative,
  cockpit: LayoutCockpit,
  cards: LayoutCards,
  editorial: LayoutEditorial,
};

const OPTIONS = {
  layout: {
    narrative: "Narrative (doctor's note)",
    cockpit: "Cockpit (numbers-led)",
    cards: "Cards (modular)",
    editorial: "Editorial (article)",
  },
  verdict: {
    paragraph: "Paragraph (verdict + next)",
    glance: "Glance (badge + sub)",
    headline: "Headline (one sentence)",
    equation: "Equation (you vs target)",
  },
  settings: {
    prose: "Prose strip",
    pills: "Pill row",
    card: "Card grid",
  },
  numbers: {
    row: "Row of 4 (dividers)",
    grid: "Grid of 4 (cards)",
    hero: "Hero + 3 secondary",
  },
  comparison: {
    inline: "Inline (small bar)",
    fullwidth: "Full-width (with copy)",
    none: "None",
  },
  imported: {
    tag: "Inline tag (default)",
    banner: "Banner above",
    card: "Card with CTA",
    none: "None",
  },
  history: {
    timeline: "Timeline",
    table: "Table",
    collapsed: "Collapsed",
  },
  loading: {
    ticklist: "Tick-list (real steps)",
    verdictOnly: "Verdict-only shimmer",
    skeleton: "Full-page skeleton",
  },
  fixture: FIXTURE_LABELS,
};

const DEFAULTS = {
  layout: "narrative",
  verdict: "paragraph",
  settings: "prose",
  numbers: "row",
  comparison: "inline",
  imported: "tag",
  history: "timeline",
  loading: "ticklist",
  fixture: "healthy",
};

function Inner() {
  const router = useRouter();
  const params = useSearchParams();

  const values = Object.fromEntries(
    Object.keys(DEFAULTS).map((k) => [k, params.get(k) || DEFAULTS[k]]),
  );

  const setParam = useCallback(
    (key, value) => {
      const next = new URLSearchParams(params.toString());
      next.set(key, value);
      router.replace(`?${next.toString()}`, { scroll: false });
    },
    [params, router],
  );

  const campaign = FIXTURES[values.fixture] || FIXTURES.healthy;
  const Layout = LAYOUTS[values.layout] || LayoutNarrative;

  return (
    <div className="bg-paper min-h-screen">
      <Toolbar values={values} options={OPTIONS} onChange={setParam} />
      <Layout campaign={campaign} variants={values} />
    </div>
  );
}

export default function DesignPreviewCampaignPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate text-[12px]">Loading…</div>}>
      <Inner />
    </Suspense>
  );
}
