/**
 * What counts as a filled-in done-for-you request. Pure, so the form and the
 * route import the SAME rules: a stricter browser would refuse an answer the
 * server takes, a looser one hands the person a spinner and a failure instead of
 * a message next to the field.
 *
 * The name and email rules are the giveaway form's, and the website rule is
 * lib/utils/webUrl's; the route adds an SSRF check the browser has no business
 * knowing about. The survey answers must be one of the onboarding survey's own
 * options, so a request and a signup are counted in the same buckets.
 */

import { validName, validEmail } from "@/lib/giveaway/applicationFields";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { ACQUISITION_SOURCES, ADS_MANAGED_BY, MONTHLY_AD_BUDGETS } from "@/lib/onboarding/surveyOptions";

export { validName, validEmail };

const oneOf = (options, v) => options.some((o) => o.value === v);

export const validBusinessName = (v) =>
  typeof v === "string" && v.trim().length > 0 && v.trim().length <= 120 && !/https?:\/\//i.test(v);

export const EMPTY_REQUEST = {
  name: "",
  email: "",
  businessName: "",
  websiteUrl: "",
  acquisitionSource: "",
  acquisitionSourceOther: "",
  adsManagedBy: "",
  monthlyAdBudget: "",
};

/** The first thing to fix, as one sentence naming the field, or null. */
export function firstProblem(v) {
  if (!validName(v.name)) return "Enter your name.";
  if (!validEmail(v.email)) return "That email address doesn't look right.";
  if (!validBusinessName(v.businessName)) return "Enter your business name.";
  if (!isWebUrl(normalizeWebUrl((v.websiteUrl || "").trim()))) return "Enter your website, like acme.com.";
  if (!oneOf(ACQUISITION_SOURCES, v.acquisitionSource)) return "Tell us how you heard about Blot.";
  if (!oneOf(ADS_MANAGED_BY, v.adsManagedBy)) return "Tell us who runs your ads today.";
  if (!oneOf(MONTHLY_AD_BUDGETS, v.monthlyAdBudget)) return "Pick your monthly ad budget.";
  return null;
}

/** The option's label for an answer key, for the notification email. */
export const surveyLabel = (options, value) => options.find((o) => o.value === value)?.label || value || "";
