/**
 * The "Earned" cell of one referral row. Its whole job is to make a blank
 * explicable: a referrer who sees a dash next to a friend who clearly did
 * subscribe assumes the program is broken. Each state says which one it is.
 */
export default function ReferralEarned({ referral }) {
  const { earned, credits, status, holdDaysLeft } = referral;

  if (earned) {
    return <span className="font-medium text-plum">+{credits.toLocaleString()}</span>;
  }

  if (status === "qualifying") {
    return (
      <span className="text-xs text-slate">
        {holdDaysLeft > 0 ? `In ${holdDaysLeft}d` : "Any time now"}
      </span>
    );
  }

  // A refunded qualifying payment. Named plainly rather than left as a dash —
  // this is the one state where the referrer lost something they might have
  // been counting on, so it's the one they most deserve a reason for.
  if (status === "void") {
    return <span className="text-xs text-slate">Refunded</span>;
  }

  return <span className="text-slate">—</span>;
}
