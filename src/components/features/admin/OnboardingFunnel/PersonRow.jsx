"use client";

import { timeAgo } from "@/lib/utils/timeAgo";
import { hostOf } from "@/lib/utils/webUrl";
import CopyButton from "../UsersDashboard/CopyButton";

/**
 * One person, from the page view to wherever they stopped.
 *
 * ⚠️ THE "STOPPED AT" COLUMN READS THE ACCOUNT FIRST WHEN THERE IS ONE. A
 * claimed lead's own stage froze at signup, so showing it would report a
 * paying customer as "opened the signup form" forever.
 */
export default function PersonRow({ person }) {
  const { account } = person;
  // Where they actually are: the post-signup step if they have an account,
  // otherwise how far the lead got.
  const stopped = account ? account.label : person.stageLabel;
  const finished = Boolean(account?.done);

  return (
    <tr className="border-b border-slate/10 last:border-0 align-top">
      <td className="px-3 py-2.5">
        {person.isAnonymous ? (
          <span className="text-slate/70 italic">no email yet</span>
        ) : (
          <span className="flex items-center gap-1.5">
            <span className="text-ink truncate max-w-[15rem]" title={person.email}>
              {person.email || "—"}
            </span>
            {person.email && <CopyButton value={person.email} />}
          </span>
        )}
      </td>

      <td className="px-3 py-2.5 text-slate">
        {person.websiteUrl ? (
          <a
            href={person.websiteUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-ink underline decoration-slate/30 underline-offset-2"
          >
            {hostOf(person.websiteUrl) || person.websiteUrl}
          </a>
        ) : (
          "—"
        )}
      </td>

      <td className="px-3 py-2.5">
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-xs ${
            finished
              ? "bg-plum/10 text-plum"
              : account
                ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                : "bg-coal/5 text-slate"
          }`}
        >
          {stopped}
        </span>
        {account && !finished && (
          <span className="ml-2 text-xs text-slate tabular-nums">
            step {account.stepIndex} of {account.totalSteps}
          </span>
        )}
      </td>

      <td className="px-3 py-2.5 text-slate">
        {account ? "Yes" : person.accountDeleted ? "Deleted" : "No"}
      </td>
      <td className="px-3 py-2.5 text-slate whitespace-nowrap">{timeAgo(person.startedAt)}</td>
      <td className="px-3 py-2.5 text-slate whitespace-nowrap">{timeAgo(person.lastSeenAt)}</td>
    </tr>
  );
}
