/**
 * The label/value rows behind each section of the detail modal. Pure and
 * separate from the layout so what the tab claims about a user can be tested
 * without rendering anything.
 */

import { formatDateTime, relativeTime } from "@/lib/utils/dateFormat";
import { normalizeUrl, displayHost } from "@/lib/admin/websiteUrl";
import { describeSignup } from "@/lib/admin/signupMethod";

const PLAN_LABELS = { free: "Free", light: "Light", pro: "Pro" };
const n = (v) => (v || 0).toLocaleString();

export function accountRows(user) {
  // "Signed up via", not "signed in with": this is the provider the account was
  // created with, not the one used most recently.
  const signup = describeSignup(user);

  return [
    { label: "Business", value: user.business },
    { label: "Name", value: user.name },
    { label: "Signed up via", value: signup.signedUpWith },
    // Only renders when a second provider was linked later.
    { label: "Also linked", value: signup.alsoLinked },
    {
      label: "Signed up",
      value: `${formatDateTime(user.createdAt)} (${relativeTime(user.createdAt)})`,
    },
    // Their newest chat, not their newest sign-in: opening this account from the
    // admin tab signs in as them, so a sign-in timestamp would count our own
    // visits as their activity.
    {
      label: "Last active",
      value: user.lastActiveAt ? relativeTime(user.lastActiveAt) : "Never chatted",
    },
    { label: "Admin", value: user.isAdmin ? "Yes" : null },
    { label: "User ID", value: user.userId, mono: true },
  ];
}

export function onboardingRows(o) {
  return [
    // Shown as the bare domain, linked to the real URL. normalizeUrl refuses
    // anything that isn't http(s) — step 1 is a free-text field and this href
    // is clicked from an admin session.
    { label: "Website", value: displayHost(o.websiteUrl), href: normalizeUrl(o.websiteUrl) },
    {
      label: "Shopify",
      value: o.shopify.connected
        ? o.shopify.shopDomain || "Connected"
        : o.shopify.skipped
          ? "Skipped"
          : null,
    },
    { label: "Brand reviewed", value: o.businessConfirmed ? "Yes" : "No" },
    { label: "Finished", value: o.completedAt ? formatDateTime(o.completedAt) : null },
  ];
}

export function surveyRows(o) {
  return [
    {
      label: "Found us via",
      value:
        o.survey.acquisitionSource &&
        [o.survey.acquisitionSource, o.survey.acquisitionSourceOther]
          .filter(Boolean)
          .join(" — "),
    },
    { label: "Ads run by", value: o.survey.adsManagedBy },
    { label: "Monthly budget", value: o.survey.monthlyAdBudget },
  ];
}

export function creditRows(user) {
  const status =
    user.subscriptionStatus && user.plan !== "free" ? ` (${user.subscriptionStatus})` : "";

  return [
    { label: "Plan", value: `${PLAN_LABELS[user.plan] || user.plan}${status}` },
    { label: "Purchased", value: n(user.purchased) },
    { label: "Plan credits", value: n(user.planCredits) },
    { label: "Spent", value: n(user.creditsSpent) },
    { label: "Granted", value: n(user.creditsGranted) },
    // What their usage actually cost us, not what we charged for it.
    { label: "Our AI cost", value: `$${user.costUsd.toFixed(2)}` },
  ];
}

export function activityRows(user) {
  return [
    { label: "Chats", value: n(user.counts.conversations) },
    { label: "Campaigns", value: n(user.counts.campaigns) },
    { label: "Products", value: n(user.counts.products) },
    { label: "Assets", value: n(user.counts.assets) },
    {
      label: "Meta",
      value: user.metaConnected ? user.metaAccount || "Connected" : "Not connected",
    },
  ];
}
