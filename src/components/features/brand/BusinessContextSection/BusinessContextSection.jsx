"use client";

import { Input, TextArea, SectionHeader } from "@/components/ui";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import IndustryDropdown from "./IndustryDropdown";
import AdRegionField from "./AdRegionField";
import { LockToggle } from "../LockToggle";
import FieldPreview from "./FieldPreview";

function ScrapeGapBanner() {
  return (
    <div className="mb-6 flex gap-3 py-1">
      <div className="w-[2px] shrink-0 rounded-full bg-apricot" />
      <div className="text-xs leading-relaxed">
        <p className="font-medium text-ink">Some fields couldn&apos;t be filled automatically</p>
        <p className="mt-0.5 text-slate">
          We couldn&apos;t find enough on your site. Fill the empty fields below to complete your kit.
        </p>
      </div>
    </div>
  );
}

function FieldSkeleton({ tall = false }) {
  return <div className={`w-full rounded-lg bg-silver/30 animate-pulse ${tall ? "h-24" : "h-10"}`} />;
}

export default function BusinessContextSection({
  business,
  onUpdate,
  isGapFilling = false,
  needsIndustryConfirm = false,
  industryConfirmed = false,
  onIndustryConfirmedChange,
  missingFields,
  // BrandKit shows a unified ScrapeGapsBanner above the tabs that covers the
  // same fields plus the Creative Voice tab fields, so it suppresses this
  // inline one to avoid duplication. Onboarding still needs the inline
  // banner since it doesn't have the top-level chrome.
  suppressGapBanner = false,
  // BrandKit renders the full "Where your ads run" region block (which captures
  // the address as its local-radius option). Onboarding keeps the plain address
  // field — region defaults are a settings concern, not an onboarding one.
  renderAdRegion = false,
  // Brand Kit follows the address with "— or — cities you serve", because those
  // are two ways to answer one question and a local business needs exactly one of
  // them. Onboarding stays address-only: a service area is a settings-grade fact,
  // and asking for it during signup adds a step most businesses can skip.
  serviceAreaField = null,
  // Name + industry only. Used by onboarding when the user skipped the website
  // URL: nothing was scraped, so every other field would be an empty box the
  // user has to fill by hand. Industry stays because Meta's special ad
  // categories are resolved from it. The hidden fields aren't lost — they're
  // editable later in Settings, and Blot asks for what it needs in chat.
  essentialsOnly = false,
  // The pre-signup panel at /start drops the address block. A street address is
  // a local-targeting setting, not part of "here is what I learned about your
  // business", and asking a stranger for one before they have an account reads
  // as a form rather than as a read. It is still there in Settings the moment
  // they sign up, and the lookup it needs belongs behind an account anyway.
  hideAddress = false,
  // Brand Kit only: (field, label) => LockToggle props or null. A locked field
  // keeps its value when the website is re-imported. Onboarding passes none.
  lockFor = null,
  // Brand Kit only: (field) => void. Description and Audience then show as text that opens a
  // drawer with room for examples and "Improve with AI". Onboarding keeps the inline boxes.
  onOpenField = null,
}) {
  const handleChange = (field, value) => {
    onUpdate({ ...business, [field]: value });
  };

  // Required-field highlight. Apricot border appears only when the caller
  // passes a missingFields Set containing the field name — used by onboarding's
  // ConfirmBusinessStep to signal what's blocking the "Looks good" button.
  // In the standalone brand page (no missingFields passed), nothing highlights.
  const isMissing = (field) => !!missingFields?.has(field);

  const lockAction = (field, label) => {
    const lock = lockFor?.(field, label);
    return lock ? <LockToggle {...lock} /> : null;
  };

  const hasScraped = !!business?.source_url;
  const hasMissingFields =
    !business?.business_description?.trim() ||
    !business?.target_audience?.trim() ||
    !business?.industry?.trim();
  const showGapBanner = hasScraped && hasMissingFields && !isGapFilling && !suppressGapBanner;

  const showSkeleton = (field) => isGapFilling && !business?.[field]?.trim();

  return (
    <div>
      {showGapBanner && <ScrapeGapBanner />}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      {/* Left Column: Name + Description */}
      <div className="space-y-6">
        <div>
          <SectionHeader label="Business Name" subtitle="What's your brand called?" action={lockAction("business_name", "Business Name")} />
          {showSkeleton("business_name") ? <FieldSkeleton /> : (
            <Input
              value={business?.business_name || ""}
              onChange={(e) => handleChange("business_name", e.target.value)}
              placeholder="Acme Inc."
              invalid={isMissing("business_name")}
            />
          )}
        </div>

        {!essentialsOnly && (
          <div>
            <SectionHeader label="Description" subtitle="The elevator pitch" action={lockAction("business_description", "Description")} />
            {showSkeleton("business_description") ? <FieldSkeleton tall /> : onOpenField ? (
              <FieldPreview value={business?.business_description} label="Description" emptyText="Add what you sell and how people buy it" onOpen={() => onOpenField("business_description")} />
            ) : (
              <TextArea
                value={business?.business_description || ""}
                onChange={(e) => handleChange("business_description", e.target.value)}
                placeholder="We help businesses do amazing things..."
                rows={3}
                resizable
                invalid={isMissing("business_description")}
              />
            )}
          </div>
        )}
      </div>

      {/* Right Column: Industry + Audience */}
      <div className="space-y-6">
        <div>
          <SectionHeader label="Industry" subtitle="What space are you in?" action={lockAction("industry", "Industry")} />
          {showSkeleton("industry") ? <FieldSkeleton /> : (
            <IndustryDropdown
              value={business?.industry || ""}
              onChange={(value) => handleChange("industry", value)}
              needsConfirmation={needsIndustryConfirm}
              confirmed={industryConfirmed}
              onConfirmedChange={onIndustryConfirmedChange}
              invalid={isMissing("industry")}
            />
          )}
        </div>

        {!essentialsOnly && (
          <div>
            <SectionHeader label="Audience" subtitle="Who are you talking to?" action={lockAction("target_audience", "Audience")} />
            {showSkeleton("target_audience") ? <FieldSkeleton tall /> : onOpenField ? (
              <FieldPreview value={business?.target_audience} label="Audience" emptyText="Add who buys and what sends them looking" onOpen={() => onOpenField("target_audience")} />
            ) : (
              <TextArea
                value={business?.target_audience || ""}
                onChange={(e) => handleChange("target_audience", e.target.value)}
                placeholder="Small business owners, busy professionals..."
                rows={3}
                resizable
              />
            )}
          </div>
        )}
      </div>
      </div>

      {/* Where your ads run. In BrandKit this is the full region picker whose
          local-radius option captures the business address (subsuming the plain
          field below). Onboarding keeps the plain address row — typing midway
          through an address would otherwise wipe lat/lng, so save only fires on
          a complete place pick from autocomplete (onSelect), not per keystroke. */}
      {essentialsOnly || hideAddress ? null : renderAdRegion ? (
        <AdRegionField business={business} onUpdate={onUpdate} />
      ) : (
        <div className="mt-8 pt-6 border-t border-silver/30">
          <SectionHeader label="Business Address (optional)" subtitle="Address for local business ad targeting" />
          <AddressAutocomplete
            value={business?.address?.line1 || ""}
            surface={serviceAreaField ? "brand_kit" : "onboarding"}
            // A street line with no coordinates can't centre a radius. Flagging it
            // here is the difference between the owner seeing why their local
            // campaign has no location and thinking Blot lost their address.
            verified={
              !business?.address?.line1
              || !!(business?.address?.lat && business?.address?.lng)
            }
            // Brand Kit has a working alternative directly below, so point at it
            // rather than leaving the user on a path that cannot succeed.
            unavailableHint={serviceAreaField
              ? "Address lookup is unavailable right now, so a typed address can't target a radius. Add the cities you serve below instead — they need no address."
              : null}
            onSelect={(addr) => onUpdate({ ...business, address: addr })}
            // Every field must be explicitly emptied — the brand-kit POST only
            // writes address columns whose keys are present, and treats a null
            // `address` as "no address change" (falls back to the flat shape).
            onRemove={() => onUpdate({
              ...business,
              address: { line1: "", line2: "", city: "", region: "", postal_code: "", country: "", lat: null, lng: null, place_id: "" },
            })}
            placeholder="123 Main St, Austin, TX 78701"
          />
          {serviceAreaField}
        </div>
      )}
    </div>
  );
}
