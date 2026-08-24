import { ArrowTrendingUpIcon, ExclamationTriangleIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { PanelHeader, ApprovalFooter } from "./PanelChrome";

// `bar` is a visual width, not a raw ratio. 42 purchases against 84,000
// impressions is 0.05%, which at true scale is an invisible sliver — the row
// would show nothing and the funnel would read as four steps. The widths are
// tuned so the shape narrows the way a funnel does; the NUMBERS are exact and
// they are what anyone actually reads.
const FUNNEL = [
  { label: "Impressions", value: "84,000", bar: 100 },
  { label: "Clicks", value: "1,512", note: "1.8% CTR", bar: 66 },
  { label: "Landing views", value: "1,200", bar: 52 },
  { label: "Purchases", value: "42", note: "$38 / sale", bar: 18 },
];

// Three recommendations, all visible at once, and NOT on a timer. An earlier
// version of this card flipped between them every 4s, which works when the card
// is the whole visual — here it shares a frame with a chat column that says
// "three things I'd do", so all three had better be on screen when a reader
// goes looking for them.
const RECS = [
  { tone: "warn", Icon: ExclamationTriangleIcon, title: "Pause Retargeting · Set B", why: "$96 spent, 2 sales. $48 each against a $40 margin." },
  { tone: "up", Icon: ArrowTrendingUpIcon, title: "Scale Best Sellers · Ad 3", why: "3.2x return over 4 days. Raise $50 to $80 a day." },
  { tone: "info", Icon: ArrowPathIcon, title: "Refresh Prospecting · Ad 1", why: "Seen 3.4 times each. Clicks down 28%." },
];

const ACCENTS = {
  up: "bg-sage/15 text-sage",
  warn: "bg-apricot/20 text-apricot-deep",
  info: "bg-plum/10 text-plum",
};

function Funnel() {
  return (
    <div className="border-b border-slate/10 px-3 py-2 md:px-4 md:py-3">
      {FUNNEL.map((row) => (
        <div key={row.label} className="flex items-center gap-2.5 py-px md:gap-3 md:py-[3px]">
          <span className="w-[76px] shrink-0 text-[10px] text-slate md:w-[86px] md:text-[11px]">{row.label}</span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-slate/10 md:h-3.5">
            <div className="h-full rounded bg-plum/35" style={{ width: `${row.bar}%` }} />
          </div>
          <div className="w-[70px] shrink-0 text-right md:w-[76px]">
            <span className="text-[11px] font-semibold tabular-nums text-ink md:text-[12px]">{row.value}</span>
            {row.note && <span className="block text-[9px] leading-tight text-slate/60">{row.note}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

// The whole panel is one decision surface: what happened, then what to do about
// it, then the two buttons. Nothing here has been done yet, which is the point.
export default function AnalyzePanel() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Analysis" meta="Last 7 days" />
      <Funnel />

      <div className="flex-1 space-y-1 overflow-hidden px-3 py-2 md:space-y-1.5 md:px-4 md:py-3">
        {RECS.map(({ tone, Icon, title, why }) => (
          <div key={title} className="flex items-start gap-2 rounded-lg bg-ink/[0.02] px-2 py-1.5 md:gap-2.5 md:px-2.5 md:py-2">
            <span className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full ${ACCENTS[tone]}`}>
              <Icon className="h-3 w-3" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight text-ink md:text-[12px]">{title}</p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate md:text-[11px]">{why}</p>
            </div>
          </div>
        ))}
      </div>

      <ApprovalFooter approveLabel="Approve all 3" denyLabel="Review each" />
    </div>
  );
}
