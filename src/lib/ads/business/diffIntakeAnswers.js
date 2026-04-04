/**
 * Diff old vs new intake answers to determine what changed.
 * Returns changed field names, semantic categories, and a human-readable summary.
 */

const BUDGET_FORMAT = (cents) => `$${(cents / 100).toFixed(0)}/day`;

function imageIds(products) {
  return new Set((products?.selectedImages || []).map((i) => i.id).filter(Boolean));
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

export function diffIntakeAnswers(oldAnswers, newAnswers) {
  if (!oldAnswers || !newAnswers) return { changed: [], categories: new Set(), summary: "" };

  const changed = [];
  const categories = new Set();
  const parts = [];

  // Product
  const oldIds = imageIds(oldAnswers.products);
  const newIds = imageIds(newAnswers.products);
  const oldProductName = oldAnswers.products?.productName || "";
  const newProductName = newAnswers.products?.productName || "";
  if (!setsEqual(oldIds, newIds) || oldProductName !== newProductName) {
    changed.push("products");
    categories.add("product");
    parts.push(`Product images or name changed${newProductName ? ` (now: "${newProductName}")` : ""}.`);
  }

  // Landing page
  const oldLP = oldAnswers.landing_page?.value || oldAnswers.landing_page?.label || "";
  const newLP = newAnswers.landing_page?.value || newAnswers.landing_page?.label || "";
  if (oldLP !== newLP) {
    changed.push("landing_page");
    categories.add("landing_page");
    parts.push(`Landing page changed to ${newLP || "default"}.`);
  }

  // Margin
  const oldMargin = oldAnswers.margin?.averageMargin || oldAnswers.margin?.value || oldAnswers.margin?.percent || 0;
  const newMargin = newAnswers.margin?.averageMargin || newAnswers.margin?.value || newAnswers.margin?.percent || 0;
  if (oldMargin !== newMargin) {
    changed.push("margin");
    categories.add("margin");
    parts.push(`Margin changed from ${oldMargin}% to ${newMargin}%.`);
  }

  // Goal / objective
  const oldGoal = oldAnswers.goal?.value || oldAnswers.goal?.label || "";
  const newGoal = newAnswers.goal?.value || newAnswers.goal?.label || "";
  if (oldGoal !== newGoal) {
    changed.push("goal");
    categories.add("goal");
    parts.push(`Goal changed from "${oldGoal}" to "${newGoal}".`);
  }

  // Budget
  const oldBudget = oldAnswers.budget?.dailyCents || 0;
  const newBudget = newAnswers.budget?.dailyCents || 0;
  const oldDuration = oldAnswers.budget?.durationDays || 14;
  const newDuration = newAnswers.budget?.durationDays || 14;
  if (oldBudget !== newBudget || oldDuration !== newDuration) {
    changed.push("budget");
    categories.add("budget");
    const budgetPart = oldBudget !== newBudget
      ? `Budget changed from ${BUDGET_FORMAT(oldBudget)} to ${BUDGET_FORMAT(newBudget)}.`
      : `Campaign duration changed from ${oldDuration} to ${newDuration} days.`;
    parts.push(budgetPart);
  }

  // Additional notes
  const oldNotes = oldAnswers.additional_notes || "";
  const newNotes = newAnswers.additional_notes || "";
  if (oldNotes.trim() !== newNotes.trim()) {
    changed.push("additional_notes");
    categories.add("notes");
    parts.push("Additional notes updated.");
  }

  return { changed, categories, summary: parts.join(" ") };
}
