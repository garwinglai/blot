"use client";

import Image from "next/image";
import Link from "next/link";

const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
};

export default function CampaignCard({ campaign }) {
  const { id, name, objective, status, insights, images = [] } = campaign;
  const styles = STATUS_STYLES[status.toLowerCase()] || STATUS_STYLES.draft;

  return (
    <Link
      href={`/ads/campaign/${id}`}
      className="block p-4 rounded-xl border border-slate/20 hover:border-plum/30 hover:bg-plum/5 transition-colors"
    >
      <div className="flex items-center justify-between mb-2">
        <span className={`flex items-center gap-1.5 text-xs font-light ${styles.text}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} />
          {status}
        </span>
      </div>

      <h3 className="text-base font-medium text-ink mb-1 line-clamp-2">{name}</h3>
      <p className="text-sm text-slate">{objective}</p>

      {images.length > 0 && (
        <div className="flex items-center gap-1.5 mt-3 mb-4 overflow-hidden">
          {images.slice(0, 4).map((src, idx) => (
            <div
              key={idx}
              className="relative w-8 h-8 rounded overflow-hidden bg-silver/30 shrink-0"
            >
              <Image
                src={src}
                alt=""
                fill
                className="object-cover"
                sizes="32px"
              />
            </div>
          ))}
          {images.length > 4 && (
            <span className="text-slate text-lg leading-none self-end pb-0.5 pl-0.5">...</span>
          )}
        </div>
      )}

      {images.length === 0 && (
        <div className="flex items-center gap-2 mt-3 mb-4">
          <div className="w-8 h-8 rounded bg-silver/30 flex items-center justify-center shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-slate/30" />
          </div>
          <span className="text-xs text-slate/50">No images</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate/10">
        <MetricItem label="Spend" value={formatCurrency(insights?.spend)} />
        <MetricItem label="Impressions" value={formatNumber(insights?.impressions)} />
        <MetricItem label="Clicks" value={formatNumber(insights?.clicks)} />
        <MetricItem label="CTR" value={`${insights?.ctr?.toFixed(2) || 0}%`} />
      </div>
    </Link>
  );
}

function MetricItem({ label, value }) {
  return (
    <div className="text-right">
      <p className="text-xs text-slate">{label}</p>
      <p className="text-sm font-medium text-ink">{value}</p>
    </div>
  );
}

function formatCurrency(cents) {
  if (!cents) return "$0.00";
  return `$${(cents / 100).toFixed(2)}`;
}

function formatNumber(num) {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}
