"use client";

import { Input, FormSelect } from "@/components/ui";
import { DONE_FOR_YOU } from "@/content/doneForYou";
import { ACQUISITION_SOURCES, ADS_MANAGED_BY, MONTHLY_AD_BUDGETS } from "@/lib/onboarding/surveyOptions";

const F = DONE_FOR_YOU.form.fields;

/**
 * The inputs. Contact details first, then the onboarding survey's three
 * questions with the same answer lists, so a request and a signup land in the
 * same buckets.
 *
 * ⚠️ The website input is not type="url": the browser would demand a scheme and
 * reject "acme.com" before normalizeWebUrl gets to it.
 */
export default function DoneForYouFields({ values, set, disabled }) {
  return (
    <>
      <Input label={F.name} value={values.name} onChange={set("name")} disabled={disabled} autoComplete="name" />
      <Input label={F.email} type="email" value={values.email} onChange={set("email")} disabled={disabled} autoComplete="email" />
      <Input label={F.businessName} value={values.businessName} onChange={set("businessName")} disabled={disabled} autoComplete="organization" />
      <Input label={F.website} value={values.websiteUrl} onChange={set("websiteUrl")} disabled={disabled} placeholder="acme.com" autoComplete="url" />

      <FormSelect
        label={F.acquisitionSource}
        value={values.acquisitionSource}
        onChange={set("acquisitionSource")}
        options={ACQUISITION_SOURCES}
        placeholder="Select one"
        disabled={disabled}
      />
      {values.acquisitionSource === "other" ? (
        <Input
          label={F.acquisitionSourceOther}
          value={values.acquisitionSourceOther}
          onChange={set("acquisitionSourceOther")}
          disabled={disabled}
        />
      ) : null}
      <FormSelect
        label={F.adsManagedBy}
        value={values.adsManagedBy}
        onChange={set("adsManagedBy")}
        options={ADS_MANAGED_BY}
        placeholder="Select one"
        disabled={disabled}
      />
      <FormSelect
        label={F.monthlyAdBudget}
        value={values.monthlyAdBudget}
        onChange={set("monthlyAdBudget")}
        options={MONTHLY_AD_BUDGETS}
        placeholder="Select a range"
        disabled={disabled}
      />
    </>
  );
}
