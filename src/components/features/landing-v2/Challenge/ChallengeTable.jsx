"use client";

import { fillAmounts } from "./challengeAmounts";

/**
 * The two-column table both sections use: what it is on the left, what it means
 * on the right. One shape for the whole page of terms, so the reader learns to
 * read it once.
 *
 * `numbered` is for the rules only, where all five have to be met and a count
 * makes that plain. The check rows are alternatives, and numbering those would
 * read as steps to follow.
 *
 * `planId` narrows the dollar figures in a row to the plan the reader picked.
 * Null prints every plan, which is what a surface with no picker needs.
 */
export default function ChallengeTable({ rows, interval, planId = null, numbered = false }) {
  return (
    <table className="mt-3 w-full border-collapse text-sm">
      {/* Lines BETWEEN rows only. Bordering the table top and bottom as well put
          a rule under every heading and a double rule wherever one table met the
          next block — whitespace already separates the sections. */}
      <tbody className="divide-y divide-ink/10">
        {rows.map((row, index) => (
          <tr key={row.name}>
            <th
              scope="row"
              className="w-[38%] py-2.5 pr-4 text-left align-top font-medium text-ink"
            >
              {numbered ? (
                <>
                  <span className="text-slate">{index + 1}.</span>{" "}
                </>
              ) : null}
              {row.name}
            </th>
            <td className="py-2.5 align-top leading-relaxed text-slate">
              {fillAmounts(row.detail, interval, planId)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
