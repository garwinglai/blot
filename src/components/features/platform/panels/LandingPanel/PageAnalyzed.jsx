"use client";

import { useProducts } from "@/hooks/products/useProducts";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";
import { ageInWords } from "@/lib/utils/ageInWords";

/**
 * The terms of the read: what it was judged against, and what it was judged to be.
 *
 * ⚠️ WHAT THE OWNER CHOSE HAS TO BE VISIBLE, NOT INFERRED FROM THE FINDINGS. The product and the
 * objective decide what half the report even means — the same page is fine for collecting an email
 * and not ready for a checkout — and they were buried mid-sentence in a grey line under the
 * verdict. Someone reopening a report a week later could not tell whether a finding was strange
 * because the page is strange or because they had picked the wrong product.
 *
 * ⚠️ AND THE ABSENCE OF A CHOICE IS ITSELF WORTH SHOWING. "No specific product" is why the match
 * check is missing, and "General review" is why nothing is judged against a campaign goal. Rendered
 * as blanks those look like Blot forgot; named, they read as a setting the owner can change.
 *
 * The address and the link to it live in the panel header, which is sticky, so this does not repeat
 * them.
 */
export default function PageAnalyzed({ audit, devices = [] }) {
  const { products } = useProducts();
  if (!audit?.url) return null;

  const product = audit.product_id
    ? (products || []).find((p) => p.dbId === audit.product_id || p.id === audit.product_id)
    : null;

  // What Blot worked out, as opposed to what the owner picked. Kept in the quieter second line.
  const read = [
    audit.page_type ? `Judged as ${lowerFirst(audit.page_type)}` : null,
    `read ${devices.length === 2 ? "on a phone and a desktop" : devices[0] === "desktop" ? "on a desktop" : "on a phone"}`,
    /**
     * ⚠️ AN AGE FOR A RECENT READ, A DATE FOR AN OLD ONE. "read on Aug 28" is the correct label a
     * week later and a misleading one the same afternoon — it reads as "just now" for anything that
     * happened today, which is exactly when a campaign build is most likely to be reusing it. Same
     * failure the build note had, and the same fix.
     */
    audit.created_at ? readWhen(audit.created_at) : null,
  ].filter(Boolean).join(", ");

  return (
    <div className="mt-1.5 space-y-0.5">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[12.5px]">
        <span>
          <span className="text-slate">Product </span>
          <span className="font-medium text-ink">{product?.title || "No specific product"}</span>
        </span>
        <span>
          <span className="text-slate">Goal </span>
          <span className="font-medium text-ink">
            {audit.objective ? objectiveLabel(audit.objective) : "General review"}
          </span>
        </span>
      </p>
      <p className="text-[12.5px] text-slate leading-relaxed">
        {read}.{audit.platform ? ` Built on ${audit.platform}.` : ""}
      </p>
    </div>
  );
}

/**
 * Under a day, say how long ago. Past that, a date is what the owner actually wants — "31 hours ago"
 * is arithmetic they have to do, where "on Aug 27" is a fact they can place.
 */
function readWhen(createdAt) {
  const hours = (Date.now() - Date.parse(createdAt)) / 3600000;
  if (Number.isFinite(hours) && hours < 24) return ageInWords(createdAt);
  return `on ${new Date(createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

/** The form's own labels, so the report cannot name the objective differently from the control. */
function objectiveLabel(key) {
  return OBJECTIVE_OPTIONS.find((o) => o.key === key)?.label || key.replace(/_/g, " ");
}

/** "Product purchase page" reads wrong mid-sentence; the model capitalises it as a title. */
function lowerFirst(s) {
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}
