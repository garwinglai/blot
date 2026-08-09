/**
 * What the plan card says about the page Blot opened, for every outcome the check can produce.
 *
 * The card used to render only when there was something to fix, which made the most reassuring
 * outcome the most invisible one: a page that checked out looked exactly like a page nobody had
 * ever opened. The owner learned nothing from silence except to wonder. So every outcome gets a
 * card, and the card says which outcome it was.
 *
 * `canOpen` is the honest half: Blot can only show the page it managed to load. A page that never
 * loaded gets the finding without the button, because a viewer that opens onto an error is worse
 * than no button at all.
 */

import { relativeTime } from "@/lib/utils/dateFormat";

// The page, as a person would say it. The full URL is on the modal's "Open the real page" link.
function host(url) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * @param {Object} check  plan_data.destination_check — { url, status, findings }
 * @returns {{ title, note, findings, canOpen, modalTitle, modalDetail, tone } | null}
 *   null when there is no record at all (a lead-form campaign that never had a page).
 */
export function presentCheck(check) {
  if (!check?.url) return null;
  const where = host(check.url);
  const findings = check.findings || [];

  switch (check.status) {
    case "issues": {
      if (!findings.length) return null; // stamped 'issues' with nothing in it — say nothing
      const critical = findings.some((f) => f.severity === "critical");
      return {
        tone: "issues",
        title: `${plural(findings.length, "recommendation")} for your landing page`,
        note: critical
          ? "One of these would stop this campaign working. None of them block the launch, so it's your call."
          : "None of these block your launch. They're what Blot would sort out first.",
        findings,
        canOpen: true,
        modalTitle: `${plural(findings.length, "recommendation")} before you launch`,
        modalDetail: "Click one to jump to it on your page. You make the changes, Blot can't edit your page.",
      };
    }

    // A page Blot already read and found clean, whose wording hasn't changed since, is not read
    // again — so the card says when it WAS read. Claiming a fresh look Blot didn't take is the
    // one thing that would make this card worth less than the silence it replaced.
    case "clean":
      return {
        tone: "clean",
        title: "Your landing page checks out",
        note: check.reused
          ? `Blot read ${where} ${relativeTime(check.checked_at)} and found nothing worth fixing. Nothing on the page has been reworded since, so it didn't read it again.`
          : `Blot opened ${where} before building this and found nothing worth fixing before you launch.`,
        findings: [],
        canOpen: true,
        modalTitle: "Your page, as Blot read it",
        modalDetail: "Nothing on it needed fixing before launch.",
      };

    // The page loaded but Blot's read of it failed. That is Blot's miss, not a page problem, and
    // saying so is better than a silence the owner reads as approval.
    case "unjudged":
      return {
        tone: "unknown",
        title: "Blot opened your landing page but couldn't finish reading it",
        note: `${where} loaded fine, so nothing here says it's broken. Have a look yourself before you launch.`,
        findings: [],
        canOpen: true,
        modalTitle: "Your page",
        modalDetail: "Blot got the page but not a verdict on it. This is what it looks like right now.",
      };

    case "unreachable":
      return {
        tone: "unknown",
        title: "Blot couldn't open your landing page",
        note: `Nothing loaded from ${where} just now. That can mean the page is down, or just that it blocks automated visits, so it isn't proof of a problem. Open it yourself and check it works before you launch.`,
        findings: [],
        canOpen: false,
      };

    case "empty":
      return {
        tone: "unknown",
        title: "Your landing page returned nothing readable",
        note: `${where} loaded but Blot found no text on it. If the page builds itself in the browser that can be normal, but it's also what a broken page looks like. Open it and confirm before you launch.`,
        findings: [],
        canOpen: false,
      };

    case "not_a_web_page":
      return {
        tone: "unknown",
        title: "Your ads point somewhere Blot can't open",
        note: `${check.url} isn't a normal web address. Check it's the destination you mean, because every click you pay for will land there.`,
        findings: [],
        canOpen: false,
      };

    default:
      return null;
  }
}
