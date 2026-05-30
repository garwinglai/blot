"use client";

import { useState } from "react";

const ACTOR_LABELS = {
  you: { label: "You", tone: "text-ink" },
  blot: { label: "Blot", tone: "text-plum" },
  meta: { label: "Meta", tone: "text-slate" },
};

export default function HistoryLog({ campaign, variant = "timeline" }) {
  if (!campaign.history?.length) return null;
  if (variant === "table") return <Table entries={campaign.history} />;
  if (variant === "collapsed") return <Collapsed entries={campaign.history} />;
  return <Timeline entries={campaign.history} />;
}

function Header({ count }) {
  return (
    <h3 className="text-xs font-medium uppercase tracking-wide text-slate/70 mb-3">
      Activity ({count})
    </h3>
  );
}

function Timeline({ entries }) {
  return (
    <div>
      <Header count={entries.length} />
      <ol className="space-y-3 relative pl-4 border-l border-slate/15">
        {entries.map((e, i) => {
          const a = ACTOR_LABELS[e.actor];
          return (
            <li key={i} className="relative">
              <span className={`absolute -left-[21px] top-1.5 w-2 h-2 rounded-full ${e.actor === "blot" ? "bg-plum" : e.actor === "meta" ? "bg-slate/50" : "bg-coal"}`} />
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm text-ink">
                  <span className={`font-medium ${a.tone}`}>{a.label}</span>{" "}
                  <span className="text-slate">{e.action.toLowerCase()}</span>
                </p>
                <span className="text-xs text-slate/60 shrink-0">{e.date}</span>
              </div>
              {e.detail && <p className="text-xs text-slate/70 mt-0.5">{e.detail}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Table({ entries }) {
  return (
    <div>
      <Header count={entries.length} />
      <div className="border border-slate/10 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <tbody>
            {entries.map((e, i) => {
              const a = ACTOR_LABELS[e.actor];
              return (
                <tr key={i} className="border-b border-slate/10 last:border-b-0">
                  <td className={`px-3 py-2 w-16 text-xs font-medium ${a.tone}`}>{a.label}</td>
                  <td className="px-3 py-2 text-ink">{e.action}{e.detail && <span className="text-slate/70 ml-2 text-xs">{e.detail}</span>}</td>
                  <td className="px-3 py-2 w-20 text-xs text-slate/60 text-right">{e.date}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Collapsed({ entries }) {
  const [open, setOpen] = useState(false);
  const visible = open ? entries : entries.slice(0, 2);
  return (
    <div>
      <button onClick={() => setOpen((v) => !v)} className="text-xs uppercase tracking-wide text-slate/70 mb-3 hover:text-ink">
        Activity ({entries.length}) {open ? "▾" : "▸"}
      </button>
      <ol className="space-y-2">
        {visible.map((e, i) => {
          const a = ACTOR_LABELS[e.actor];
          return (
            <li key={i} className="text-sm">
              <span className={`font-medium ${a.tone}`}>{a.label}</span>{" "}
              <span className="text-slate">{e.action.toLowerCase()}</span>
              {e.detail && <span className="text-slate/70 ml-1.5 text-xs">· {e.detail}</span>}
              <span className="text-slate/50 text-xs ml-2">{e.date}</span>
            </li>
          );
        })}
      </ol>
      {!open && entries.length > 2 && (
        <button onClick={() => setOpen(true)} className="text-xs text-slate hover:text-ink mt-2">
          View all {entries.length} →
        </button>
      )}
    </div>
  );
}
