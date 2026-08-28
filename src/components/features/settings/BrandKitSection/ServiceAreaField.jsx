"use client";

import { useState } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useCampaignDefaults } from "@/hooks/settings";
import CitiesPanel from "@/components/features/ads/RegionPicker/CitiesPanel";

/**
 * "Or the cities you serve" — the second half of the where-you-operate block in
 * Brand Kit → Business, sitting directly under the address it is an alternative
 * to. The `or` divider is the whole point: these are two ways to answer one
 * question, and a business needs to supply exactly one of them.
 *
 * ⚠️ THIS IS NOT THE RETIRED REGION PICKER. That control pinned a standing region
 * that overrode Blot's per-campaign judgement, and was removed on purpose. Where a
 * given campaign runs is still Blot's call, each time. What this stores is a FACT
 * — the same durable business data as the address above it. A florist serves metro
 * Atlanta whether or not they are running ads this week.
 *
 * ⚠️ WHY IT EXISTS. Local targeting used to require a street address, so a business
 * without one could not be targeted at all: live on 2026-08-16 an Atlanta studio
 * was asked for its address six times and got no campaign, while the word "Atlanta"
 * sat in its own scraped description the entire time. Blot reads that city now, and
 * writes back what it worked out, so the next campaign starts from a known fact
 * instead of re-deriving it from prose — or asking again.
 *
 * Writes the same campaign_defaults.geo.intent slot Blot writes, so the owner's
 * edit and Blot's inference stay one setting rather than two that can disagree.
 */
export default function ServiceAreaField() {
  const { geo: defaultGeo, setSection } = useCampaignDefaults();
  const savedIntent = defaultGeo?.intent || null;
  const savedCities = savedIntent?.type === "cities" ? savedIntent.cities || [] : [];

  const [cities, setCities] = useState(savedCities);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const keyOf = (c) => `${(c.name || "").toLowerCase()}|${(c.region || "").toLowerCase()}`;
  const savedKeys = new Set(savedCities.map(keyOf));
  // ⚠️ ADDITIONS ONLY. The Save button used to appear on any difference from the
  // saved set, which meant deleting a city armed a button the owner then had to
  // press to make the deletion real — an easy way to think you removed somewhere
  // you no longer serve and still be advertising there. Removals commit
  // immediately (below); the button exists purely to confirm additions, which is
  // the one case where the owner may still be mid-thought.
  const additions = cities.filter((c) => !savedKeys.has(keyOf(c)));

  const persist = async (list) => {
    setSaving(true);
    setError(null);
    try {
      // Clearing every city removes the default outright rather than storing an
      // empty one — an empty list is not a targetable area, and keeping it would
      // look like a decision the owner never made.
      const value = list.length
        ? {
            intent: {
              type: "cities",
              cities: list,
              states: [],
              label: list.length <= 3
                ? list.map((c) => c.name).join(", ")
                : `${list.length} cities`,
            },
            behavior: "use_default",
            source: "owner",
          }
        : null;
      await setSection("geo", value);
      return true;
    } catch (err) {
      setError(err.message || "Couldn't save service area");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = (c) => setCities((prev) => [...prev, c]);

  /**
   * Removing a city writes straight through — no button, no confirm step.
   * Deleting is already the deliberate act; asking for a second one is how a
   * removal gets half-done. Rolls the row back if the write fails, so the list
   * never claims something the server didn't accept.
   */
  const handleRemove = async (c) => {
    const before = cities;
    const next = cities.filter((s) => keyOf(s) !== keyOf(c));
    setCities(next);
    // An unsaved addition never reached the server, so dropping it needs no write.
    if (!savedKeys.has(keyOf(c))) return;
    const ok = await persist(next);
    if (!ok) setCities(before);
  };

  return (
    <div className="mt-5">
      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-silver/40" />
        <span className="text-[11px] uppercase tracking-wide text-ink/40">or</span>
        <span className="h-px flex-1 bg-silver/40" />
      </div>

      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-ink/50">Cities you serve</p>
          <p className="text-[13px] text-ink/60 mt-0.5">
            Use this when there&apos;s no address to centre a radius on
          </p>
        </div>
        {savedCities.length > 0 && !additions.length && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-plum/10 text-plum text-[11px] font-medium shrink-0">
            <CheckCircleIcon className="w-3 h-3" />
            {saving ? "Saving…" : (savedIntent?.label || `${savedCities.length} cities`)}
          </span>
        )}
      </div>

      <div className="mt-3">
        <CitiesPanel
          selectedCities={cities}
          onAdd={handleAdd}
          onRemove={handleRemove}
          disabled={saving}
        />
      </div>

      {savedIntent?.source === "blot_inferred" && !additions.length && savedCities.length > 0 && (
        <p className="mt-2 text-[11px] text-ink/50 leading-snug">
          Blot worked this out from your business description. Change it any time.
        </p>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2.5 rounded-md border border-apricot/50/20 bg-apricot/10">
          <ExclamationTriangleIcon className="w-4 h-4 text-apricot-deep mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        </div>
      )}

      {additions.length > 0 && (
        <div className="mt-3 flex items-center justify-end">
          <button
            type="button"
            onClick={() => persist(cities)}
            disabled={saving}
            className="px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving…" : additions.length === 1 ? "Save city" : "Save cities"}
          </button>
        </div>
      )}
    </div>
  );
}
