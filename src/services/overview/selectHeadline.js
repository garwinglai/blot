/**
 * Headline selector — picks the single biggest problem and biggest win
 * across all detector outputs and the pending lifecycle_actions list.
 *
 * Pure deterministic ranker. No LLM. The synthesis layer renders these
 * structured tokens into Blot's voice ("Frequency hit fatigue zone — but
 * Ad 3 is converting at 2.4× the campaign average").
 */

const SEVERITY_RANK = { warning: 3, watch: 2, info: 1 };

export function selectHeadline({ sinceLastChecked = [], thingsToWatch = [], wins = [], pendingActions = [] }) {
  const biggestProblem = pickBiggestProblem({ sinceLastChecked, thingsToWatch, pendingActions });
  const biggestWin = pickBiggestWin(wins);
  return { biggest_problem: biggestProblem, biggest_win: biggestWin };
}

function pickBiggestProblem({ sinceLastChecked, thingsToWatch, pendingActions }) {
  const candidates = [];

  // Pending actions outrank trend findings — they're already-evaluated,
  // crossed thresholds with structured reasoning. The synthesis layer can
  // pull the action's reasoning string verbatim.
  for (const action of pendingActions) {
    if (action.severity === "warning" || action.severity === "critical") {
      candidates.push({
        source: "action",
        severity_rank: action.severity === "critical" ? 4 : 3,
        magnitude: 0,
        payload: {
          kind: "action",
          action_type: action.action_type,
          severity: action.severity,
          reasoning: action.reasoning,
        },
      });
    }
  }

  // Since-you-last-checked findings — only warning severity counts as a
  // "biggest problem"; watches go in the section, not the headline.
  for (const f of sinceLastChecked) {
    if (f.severity === "warning") {
      candidates.push({
        source: "since",
        severity_rank: SEVERITY_RANK.warning,
        magnitude: percentMagnitude(f),
        payload: {
          kind: "since",
          metric: f.label,
          severity: f.severity,
          threshold_label: f.threshold_label,
          current_value: f.current_value,
          prev_value: f.prev_value,
        },
      });
    }
  }

  // Things-to-watch warnings — forward-looking; pulled in only if no current
  // crossed threshold exists.
  for (const f of thingsToWatch) {
    if (f.severity === "warning") {
      candidates.push({
        source: "watch",
        severity_rank: SEVERITY_RANK.warning - 0.5,  // slightly lower than current breach
        magnitude: 0,
        payload: {
          kind: "watch",
          metric: f.label,
          severity: f.severity,
          threshold_label: f.threshold_label,
        },
      });
    }
  }

  if (candidates.length === 0) return null;

  // Top severity_rank wins; ties broken by magnitude.
  candidates.sort((a, b) => {
    if (b.severity_rank !== a.severity_rank) return b.severity_rank - a.severity_rank;
    return b.magnitude - a.magnitude;
  });

  return candidates[0].payload;
}

function pickBiggestWin(wins) {
  if (!wins || wins.length === 0) return null;
  // Wins are already sorted by magnitude in detectWins, but re-sort defensively.
  const sorted = [...wins].sort((a, b) => b.magnitude - a.magnitude);
  const top = sorted[0];
  return {
    kind: "win",
    scope: top.scope,
    label: top.label,
    metric: top.evidence?.metric,
    value: top.evidence?.value,
    comparator: top.evidence?.comparator,
    comparator_value: top.evidence?.comparator_value,
    magnitude: top.magnitude,
  };
}

function percentMagnitude(finding) {
  if (!finding.threshold_label) return 0;
  const m = String(finding.threshold_label).match(/([+-]?\d+)%/);
  return m ? Math.abs(Number(m[1])) : 0;
}
