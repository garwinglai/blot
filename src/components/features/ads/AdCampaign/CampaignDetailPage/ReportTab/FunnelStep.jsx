"use client";

/**
 * One funnel step as a card with the same three parts every time: the step and its count, how
 * many got here from the step before, and what each one cost.
 *
 * ⚠️ ONE SHAPE IN EVERY CARD SO THE EYE LEARNS IT ONCE. Each part is a value line and one line
 * saying how it compares with normal, and that comparison is a short sentence ("Above the normal
 * 0.7% to 2.4%"), not a range plus a separate standing word. Cost sits at the foot behind a
 * hairline, so the costs line up across the row however much sits above them. Color only marks
 * a judgment: sage the good side, apricot the bad, and a rate and a cost have opposite good sides.
 */
const RATE = { above: ["Above", "text-sage-deep"], below: ["Below", "text-apricot-deep"], within: ["In", "text-slate"] };
const COST = { low: ["Below", "text-sage-deep"], high: ["Above", "text-apricot-deep"], normal: ["In", "text-slate"] };

// Whole dollars drop their cents, so a band reads "$17 to $30".
const money = (c) => {
  const d = c / 100;
  return `$${d.toLocaleString("en-US", Number.isInteger(d) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** A rate under 10% keeps a decimal, above it rounds: 2.84% is a real difference, 69.8% is not. */
const pct = (p) => `${p < 10 ? p.toFixed(2) : Math.round(p)}%`;

export default function FunnelStep({ r }) {
  const cost = r.cost;
  return (
    <li className="flex flex-col rounded-xl bg-card px-4 py-3.5">
      <p className="text-[12px] font-medium text-slate">{r.label}</p>
      <p className="mt-1 text-[24px] font-semibold leading-none tracking-tight tabular-nums text-ink">
        {r.count == null ? "" : r.count.toLocaleString()}
      </p>

      {r.overflow && <Part value="More than came in" />}
      {!r.overflow && r.ratePct != null && (
        <Part
          value={<><Num>{pct(r.ratePct)}</Num>{r.of && ` of ${r.of}`}</>}
          compare={versus(RATE[r.standing], r.normal)}
        />
      )}

      {cost && (
        <div className="mt-auto pt-3">
          <div className="border-t border-silver/50 pt-2.5">
            <Part
              flush
              value={<><Num>{money(cost.cents)}</Num> {cost.per}</>}
              compare={cost.normal && versus(COST[cost.standing], `${money(cost.normal.low)} to ${money(cost.normal.high)}`)}
            />
          </div>
        </div>
      )}
    </li>
  );
}

/** "Above the normal 0.7% to 2.4%", colored by side; "Normal is …" when the data can't judge yet. */
function versus(side, normal) {
  if (!normal) return null;
  if (!side) return { text: `Normal is ${normal}`, cls: "text-slate" };
  const [word, cls] = side;
  return { text: word === "In" ? `In the normal range, ${normal}` : `${word} the normal ${normal}`, cls };
}

function Part({ value, compare, flush = false }) {
  return (
    <div className={flush ? "" : "mt-3"}>
      <p className="text-[12.5px] leading-snug text-ink/80">{value}</p>
      {compare && <p className={`mt-0.5 text-[11.5px] leading-snug ${compare.cls}`}>{compare.text}</p>}
    </div>
  );
}

const Num = ({ children }) => <span className="font-semibold tabular-nums text-ink">{children}</span>;
