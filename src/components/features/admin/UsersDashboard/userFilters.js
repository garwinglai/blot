/**
 * Search and the funnel filter. Pure — the interesting question this tab
 * answers is "who stalled and where", and that must be testable.
 */

export const FILTERS = [
  { id: "all", label: "Everyone" },
  { id: "stalled", label: "Stalled" },
  { id: "paywall", label: "Stopped at paywall" },
  { id: "completed", label: "Completed" },
  { id: "paying", label: "Paying" },
];

export function matchesFilter(user, filter) {
  const o = user.onboarding;
  switch (filter) {
    // Started onboarding, didn't finish it. Excludes signups who never began,
    // who are a different problem (they never saw the product at all).
    case "stalled":
      return !o.done && o.started;
    case "paywall":
      return !o.done && o.stepId === "paywall";
    case "completed":
      return o.done;
    case "paying":
      return user.plan !== "free";
    default:
      return true;
  }
}

export function filterUsers(users, { query = "", filter = "all" } = {}) {
  const q = query.trim().toLowerCase();

  return users.filter((u) => {
    if (!matchesFilter(u, filter)) return false;
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.business || "").toLowerCase().includes(q) ||
      (u.name || "").toLowerCase().includes(q) ||
      u.userId.includes(q)
    );
  });
}
