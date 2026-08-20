"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { useAssets } from "@/hooks/brand";
import { disclosureForCreative } from "@/lib/ads/creative/aiMediaDisclosure";

/**
 * The one job the push cannot do for the owner.
 *
 * Meta requires advertisers to declare AI-made pictures, via a checkbox on the
 * ad — and it is not in the Marketing API, so Blot can neither tick it nor
 * verify it was ticked (see lib/ads/creative/aiMediaDisclosure.js for the probe
 * that established that). Everything else on this page is Blot's to get right.
 * This is the one thing that is the owner's, and it only becomes doable AFTER
 * the push, on a screen that is not this one.
 *
 * ⚠️ SO IT SITS AT THE TOP AND SHOWS THE BOX. A line of instructions about a
 * control the reader has never seen, on a page they are about to leave, is a
 * line they will not act on. The replica below is what they are hunting for in
 * Ads Manager, drawn rather than screenshotted so it stays sharp and follows
 * the theme.
 *
 * The consequences live behind a disclosure, not in the alert. Leading with
 * penalties on a page whose job is "press launch" reads as a threat; the owner
 * who wants to know what is at stake can open it, and the number of people who
 * tick a box goes up when the ask is short.
 *
 * Renders nothing when every picture is the owner's own — an alert that appears
 * on every campaign regardless is one people learn to scroll past.
 */
export default function AiLabelNotice({ planId }) {
  const { draft } = useCohortDraft(planId);
  const { rawAssets } = useAssets();
  const [open, setOpen] = useState(false);

  const { count, total, anyUncertain } = useMemo(() => {
    const creatives = (draft?.creatives || []).filter((c) => c?.asset_id || c?.cards?.length);
    const byId = Object.fromEntries((rawAssets || []).map((a) => [a.id, a]));
    const calls = creatives.map((c) => disclosureForCreative(c, byId));
    return {
      count: calls.filter((d) => d.discloses).length,
      total: calls.length,
      anyUncertain: calls.some((d) => d.discloses && !d.certain),
    };
  }, [draft, rawAssets]);

  if (count === 0) return null;

  const which = count === total
    ? total === 1 ? "This ad's picture was" : "Your ads' pictures were"
    : `${count} of your ${total} ads have pictures that were`;

  return (
    <section className="rounded-lg border border-apricot/40 bg-apricot/[0.07] p-4">
      <h3 className="text-[14px] font-semibold text-ink">
        You need to label these ads as AI on Meta
      </h3>
      <p className="mt-1 text-[13px] leading-relaxed text-ink/80">
        {which} made with AI{anyUncertain ? ", or Blot can't confirm otherwise" : ""}. Meta requires
        advertisers to declare that, and it is the one setting Blot can&apos;t send for you.
        After you launch, open each ad in Ads Manager and tick this box:
      </p>

      {/* What they are looking for, drawn to match Ads Manager. */}
      <div className="mt-3 rounded-md border border-slate/25 bg-card p-3">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 rounded-[3px] border-2 border-slate/50 bg-paper"
          />
          <div className="min-w-0">
            <p className="text-[13px] text-ink">Ad includes media created or edited with AI</p>
            <p className="mt-0.5 text-[12px] leading-snug text-slate">
              Checking this box may add an AI info label to your ad.{" "}
              <span className="text-plum">About AI transparency</span>
            </p>
          </div>
        </div>
      </div>
      <p className="mt-2 text-[12px] text-slate">
        In Ads Manager it sits just above Primary text, on every ad.
      </p>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-slate transition-colors hover:text-plum"
      >
        <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        <span>{open ? "Hide what happens if you don't" : "What happens if you don't"}</span>
      </button>

      {open && (
        <div className="mt-2 space-y-2 border-t border-apricot/30 pt-3 text-[12px] leading-relaxed text-slate">
          <p>
            <span className="font-medium text-ink">Meta rejects the ad.</span> If its review decides
            you should have declared and didn&apos;t, the ad is disapproved. That is a delay, and
            you can fix it and resubmit.
          </p>
          <p>
            <span className="font-medium text-ink">Doing it repeatedly costs the account.</span>{" "}
            Meta says repeated failure to disclose may bring penalties against the advertiser:
            warnings, reduced delivery, and in the worst case restrictions on the ad account. For a
            business running one account, that is the part that actually hurts.
          </p>
          <p>
            <span className="font-medium text-ink">Don&apos;t rely on Meta noticing for you.</span>{" "}
            It labels its own AI tools automatically, and third-party images that carry the
            industry provenance tag. Blot&apos;s image generator is not known to add that tag, so
            assume these ads are not detected and declare them yourself.
          </p>
          <p>
            <span className="font-medium text-ink">The label itself costs you nothing.</span> Meta
            has published no delivery penalty for carrying it, and AI-made ad creative is ordinary
            now. Ticking a box you didn&apos;t strictly need is the cheap mistake here.
          </p>
        </div>
      )}
    </section>
  );
}
