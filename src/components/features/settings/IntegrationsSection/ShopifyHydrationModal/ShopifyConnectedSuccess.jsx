"use client";

export default function ShopifyConnectedSuccess({
  result,
  onGoToProducts,
  onClose,
}) {
  const productCount = result?.products?.count || 0;

  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        <SummaryRow
          label={`${productCount} product${productCount !== 1 ? "s" : ""} imported`}
          actionLabel="Go to products"
          onAction={onGoToProducts}
        />
      </ul>

      <button
        onClick={onClose}
        className="w-full px-4 py-3 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium transition-colors"
      >
        Done
      </button>
    </div>
  );
}

function SummaryRow({ label, actionLabel, onAction }) {
  return (
    <li className="flex items-center justify-between gap-4 rounded-lg bg-silver/10 px-4 py-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-1.5 h-1.5 rounded-full bg-plum shrink-0" />
        <span className="text-sm text-ink truncate">{label}</span>
      </div>
      <button
        onClick={onAction}
        className="text-sm font-medium text-ink underline underline-offset-4 decoration-silver hover:decoration-ink transition-colors shrink-0"
      >
        {actionLabel}
      </button>
    </li>
  );
}
