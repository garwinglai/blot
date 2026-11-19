import { groupMoves, SORTERS } from "./moveSort";

/**
 * The title of the card the board lists first, for the folded drawer's header. Same order as
 * ReportMoves: the spend cap and platform cards pin on top, then the ranked board. Null when the
 * first card has no written title, so the header never shows a raw action key.
 */
export function topMoveTitle(moves) {
  if (!moves) return null;
  const board = [...groupMoves(moves.executable || []), ...(moves.ledger || []).map((l) => ({ data: l }))]
    .sort((x, y) => SORTERS.important(x.data, y.data));
  const first = moves.accountCap || moves.platform?.[0] || board[0]?.data || moves.questions?.[0] || null;
  return first?.signal_data?.title || first?.title || null;
}

/**
 * Split the campaign's findings into what the moves drawer shows and what stays with the read.
 *
 * ⚠️ ONE SPLIT FOR BOTH SURFACES. The drawer rides under every tab while the alerts stay in the
 * analysis, and a finding has to land in exactly one of them: one problem, one card.
 *
 * Operational criticals (pixel or delivery broken) stay with the read, since they invalidate it.
 * The account spend cap is the one block Blot can fix itself, so it becomes an action card, and
 * a platform finding carries its own button, so it is a move too. While the analysis streams
 * nothing is ready yet, so every list is empty.
 *
 * Open questions get their own list. Blot is asking the owner something rather than proposing a
 * change, and the card answers in place (ReportQuestionItem) instead of opening chat.
 */
export function deriveMoves({ streaming, diagnoses = [], actions = [], dismissed = [], ledger = [], ledgerDismissed = [], completed = [], ledgerCompleted = [] }) {
  const live = (list) => (streaming ? [] : list || []);
  const found = live(diagnoses);
  const accountCap = found.find((d) => d.signal_data?.key === "account_spend_cap_reached") || null;
  const openLedger = live(ledger);
  const isAlert = (d) => (d.severity === "critical" || d.signal_data?.operational) && !d.signal_data?.platform_cta;
  const moves = {
    accountCap,
    platform: found.filter((d) => d.signal_data?.platform_cta),
    executable: live(actions),
    ledger: openLedger.filter((l) => l.kind !== "question"),
    questions: openLedger.filter((l) => l.kind === "question"),
    dismissed: live(dismissed),
    ledgerDismissed: live(ledgerDismissed),
    completed: live(completed),
    ledgerCompleted: live(ledgerCompleted),
  };
  // Linked moves count once, the way the board lists them.
  const actionCount = (accountCap ? 1 : 0) + moves.platform.length + groupMoves(moves.executable).length + moves.ledger.length;
  return {
    moves,
    alerts: found.filter(isAlert).filter((d) => d.signal_data?.key !== "account_spend_cap_reached"),
    actionCount,
    questionCount: moves.questions.length,
    liveCount: actionCount + moves.questions.length,
    historyCount: moves.dismissed.length + moves.ledgerDismissed.length + moves.completed.length + moves.ledgerCompleted.length,
  };
}
