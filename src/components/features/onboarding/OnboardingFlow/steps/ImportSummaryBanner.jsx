"use client";

/**
 * Summary banner shown at the review step for non-Shopify users.
 * Displays "Found X images from your website" with thumbnail previews.
 */
export default function ImportSummaryBanner({ brandImport }) {
  const { status, result } = brandImport;

  if (status !== "done" && status !== "idle") return null;

  const images = result?.productImages || [];
  if (images.length === 0) return null;

  const previews = images.slice(0, 4);

  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <svg className="w-4 h-4 shrink-0 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        <span className="text-sm text-emerald-700">
          Found {images.length} image{images.length !== 1 ? "s" : ""} from your website
        </span>
      </div>
      <div className="flex gap-2 pl-6">
        {previews.map((img) => (
          <div key={img.id} className="w-12 h-12 rounded-md overflow-hidden bg-emerald-100/50 shrink-0">
            <img src={img.url} alt={img.description || img.file_name} className="w-full h-full object-cover" />
          </div>
        ))}
        {images.length > 4 && (
          <div className="w-12 h-12 rounded-md bg-emerald-100/50 flex items-center justify-center shrink-0">
            <span className="text-[10px] text-emerald-600 font-medium">+{images.length - 4}</span>
          </div>
        )}
      </div>
    </div>
  );
}
