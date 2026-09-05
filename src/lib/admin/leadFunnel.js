/**
 * The whole onboarding journey as one list of people.
 *
 * Pure — hand it rows, get back the funnel and the people in it. The reads live
 * in gatherLeads.js, the same split gatherUsers.js/userRollup.js already uses.
 *
 * ⚠️ ONE PERSON IS ONE ROW HERE EVEN THOUGH THEY LIVE IN TWO TABLES. Before
 * signup somebody is an `onboarding_leads` row; after it they are a
 * `user_profiles` row, and the lead is the thing that links them (claimed_by).
 * Reporting those separately is what made "did they finish onboarding" two
 * different questions with two different answers, neither of them the one worth
 * asking, which is: where did this person stop?
 */

import { ARRIVED, LEAD_STAGE_LABELS, furthestStage, stageIndex } from "@/lib/onboarding/leadStages";
import { describeOnboarding } from "./onboardingPhase";

/**
 * The furthest point a lead row proves they reached.
 *
 * ⚠️ `stage` ALONE IS NOT IT, BECAUSE THE COLUMN MOVES BACKWARDS. Closing the
 * signup form writes the stage back to `done` (leaveSignup in LeadFlow), so the
 * person who got all the way to the account form and hesitated — the single most
 * chaseable person in the table — would otherwise be filed under "read the
 * report and left". The row's other columns only ever move forwards, so they are
 * the honest floor.
 *
 * ⚠️ KNOWN GAP: a signup form that was opened and closed leaves NO trace once
 * the stage is rewritten, so that person reports as `done`. Recovering it needs
 * a high-water-mark column, which is not worth a migration for a distinction
 * that does not change what you do about them — you email them either way.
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
   * ⚠️ CLAIMED, BUT THE PROFILE IS GONE: THE ACCOUNT WAS DELETED. The lead row
   * survives account deletion on purpose (it is the record of what we told
   * somebody before they paid us anything), so this is not corruption.
   *
   * ⚠️ IT MUST NOT READ AS "STOPPED AT THE SIGNUP FORM". Their stage froze at
   * `signup` when they converted, so without this they appear as people who got
   * to the account form and bailed — which is a list you would go and email.
   * They already signed up. There is nobody to chase.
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
 * ⚠️ `onboarding_completed` IS NOT "THEY FINISHED", AND HAS NOT BEEN SINCE
 * 2026-09-01. scripts/finish-stranded-onboarding.mjs deliberately set it on
 * accounts that never finished, because retiring /onboarding left them with no
 * route that could ever flip it — and the flag gates credits and hides the
 * Getting Started checklist, so `false` stranded them permanently outside both.
 * That was the right call for those accounts and it must NOT be reverted.
 *
 * The cost is that the column now answers "is this account unblocked", and
 * counting it as "finished onboarding" reported 10 of 10 when the true number
 * was 7. So completion is derived instead.
 *
 * ⚠️ `businessConfirmed` IS THE EVIDENCE, AND IT IS RELIABLE BECAUSE OF
 * resolveStep. Reaching the paywall legitimately requires pressing "Looks
 * good!", which is the only thing that sets it — see the guard in
 * lib/onboarding/steps.js, which puts anyone past the review without it back on
 * the review. So completed-without-it is exactly the administrative case.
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
 * ⚠️ THESE ARE NOT AN EDGE CASE, THEY ARE EVERYONE WHO SIGNED UP BEFORE /start
 * EXISTED. Dropping them would make the funnel's last step smaller than the
 * number of real customers, which is the one number here nobody would question.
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
   * ⚠️ EACH STEP COUNTS EVERYONE WHO REACHED IT *OR BEYOND*, not everyone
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
