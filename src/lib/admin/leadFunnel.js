/**
 * The whole onboarding journey as one list of people.
 *
 * Pure — hand it rows, get back the funnel and the people in it. The reads live
 * in gatherLeads.js, the same split gatherUsers.js/userRollup.js already uses.
 *
 * ⚠️ One person is one row here even though they live in two tables. Before
 * signup somebody is an `onboarding_leads` row, after it a `user_profiles` row,
 * linked by the lead's `claimed_by`. The question this answers is where the
 * person stopped.
 */

import { ARRIVED, LEAD_STAGE_LABELS, furthestStage, stageIndex } from "@/lib/onboarding/leadStages";
import { describeOnboarding } from "./onboardingPhase";

/**
 * The furthest point a lead row proves they reached.
 *
 * ⚠️ `stage` alone is not it, because the column moves backwards. Closing the
 * signup form writes the stage back to `done` (leaveSignup in LeadFlow). The
 * row's other columns only move forwards, so they are the honest floor.
 *
 * Known gap: a signup form that was opened and closed leaves no trace once the
 * stage is rewritten, so that person reports as `done`.
 */
export function reachedStage(lead) {
  let reached = lead.stage || ARRIVED;

  // Both are written together, by the only request that starts an analysis.
  if (lead.email || lead.website_url) reached = furthestStage(reached, "identify");
  // The cheap first read. Present means they were asked "is this your website?"
  if (lead.identity) reached = furthestStage(reached, "confirm_site");
  // Answered on the industry gate, which sits at the end of the report.
  if (lead.industry) reached = furthestStage(reached, "done");

  return reached;
}

/** Did this lead get far enough to have seen Blot's work? */
const sawReport = (stage) => stageIndex(stage) >= stageIndex("done");

/**
 * One person, whether they have an account yet or not.
 *
 * `account` is null for anyone still pre-signup. When it is set, the label comes
 * from describeOnboarding so the post-signup half reads in the same words the
 * Users tab uses — and, critically, in the same words the user saw on screen.
 */
function fromLead(lead, profileByUserId) {
  const stage = reachedStage(lead);
  const profile = lead.claimed_by ? profileByUserId.get(lead.claimed_by) : null;

  /**
   * ⚠️ Claimed, but the profile is gone: the account was deleted. The lead row
   * survives account deletion on purpose, so this is not corruption. Their stage
   * froze at `signup`, and without this flag they would read as someone who
   * bailed at the signup form and needs chasing.
   */
  const accountDeleted = Boolean(lead.claimed_by) && !profile;

  return {
    id: lead.id,
    email: lead.email,
    websiteUrl: lead.website_url,
    startedAt: lead.created_at,
    lastSeenAt: lead.updated_at,
    stage,
    stageLabel: accountDeleted
      ? "Signed up, account since deleted"
      : LEAD_STAGE_LABELS[stage] || stage,
    // Nothing but a page view. There is no email to chase, and saying so is more
    // useful than an empty cell that looks like a bug.
    isAnonymous: stage === ARRIVED,
    sawReport: sawReport(stage),
    accountDeleted,
    account: profile ? describeAccount(profile) : null,
    claimedAt: lead.claimed_at,
  };
}

/**
 * ⚠️ `onboarding_completed` means "this account is unblocked", not "they
 * finished". scripts/finish-stranded-onboarding.mjs set it on accounts that
 * never finished, because the flag gates credits and the Getting Started
 * checklist. Do not revert those flags. Completion is derived instead.
 *
 * ⚠️ `businessConfirmed` is the evidence. Only "Looks good!" sets it, and
 * resolveStep in lib/onboarding/steps.js puts anyone past the review without it
 * back on the review. So completed-without-it is the by-hand case.
 */
function describeAccount(profile) {
  const phase = describeOnboarding(profile);
  const unstranded = phase.done && !phase.businessConfirmed;

  return {
    userId: profile.user_id,
    email: profile.email,
    // What the product thinks: unblocked, in /home, past the paywall.
    unblocked: phase.done,
    // What actually happened: they walked the flow and confirmed their business.
    done: phase.done && phase.businessConfirmed,
    // Flipped by hand, never by the person. Worth chasing, and worth never
    // counting as a conversion.
    unstranded,
    label: unstranded ? "Marked complete by hand" : phase.label,
    completedAt: phase.completedAt,
    stepIndex: phase.stepIndex,
    totalSteps: phase.totalSteps,
  };
}

/**
 * An account that no lead points at.
 *
 * ⚠️ These are everyone who signed up before /start existed. Dropping them would
 * make the funnel's last step smaller than the number of real customers.
 */
function fromOrphanAccount(profile) {
  return {
    id: `account:${profile.user_id}`,
    email: profile.email,
    websiteUrl: profile.onboarding_state?.websiteUrl || null,
    startedAt: profile.created_at,
    lastSeenAt: profile.updated_at,
    stage: "signup",
    stageLabel: "Signed up before /start existed",
    isAnonymous: false,
    sawReport: false,
    account: describeAccount(profile),
    claimedAt: null,
  };
}

export function rollupLeadFunnel({ leads = [], profiles = [] }) {
  const profileByUserId = new Map(profiles.map((p) => [p.user_id, p]));

  const claimedUserIds = new Set(leads.map((l) => l.claimed_by).filter(Boolean));
  const people = [
    ...leads.map((lead) => fromLead(lead, profileByUserId)),
    ...profiles.filter((p) => !claimedUserIds.has(p.user_id)).map(fromOrphanAccount),
  ].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

  /**
   * Each step counts everyone who reached it or beyond, not everyone
   * sitting on it. A funnel whose steps are mutually exclusive reads as though
   * people leaked out at the top, when what actually happened is they moved on.
   */
  const funnel = {
    arrived: people.length,
    gaveEmail: people.filter((p) => !p.isAnonymous).length,
    sawReport: people.filter((p) => p.sawReport || p.account).length,
    createdAccount: people.filter((p) => p.account).length,
    // Derived, not the column — see describeAccount.
    finishedOnboarding: people.filter((p) => p.account?.done).length,
    // Not a funnel step. The gap between this and the column, so the number
    // above can be trusted without anyone having to remember why it is smaller.
    markedByHand: people.filter((p) => p.account?.unstranded).length,
  };

  return { funnel, people };
}
