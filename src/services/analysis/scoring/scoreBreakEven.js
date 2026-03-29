/**
 * Signal 1: Break-even — actual ROAS vs break-even ROAS.
 * "near" = within 10% of break-even (0.9x to 1.1x).
 */

export function scoreBreakEven(actualROAS, breakEvenROAS) {
  if (!breakEvenROAS || breakEvenROAS <= 0 || actualROAS == null) {
    return { signal: "break_even", status: "insufficient_data", actualROAS, breakEvenROAS, ratio: null };
  }

  const ratio = actualROAS / breakEvenROAS;
  let status;
  if (ratio >= 1.1) status = "above";
  else if (ratio >= 0.9) status = "near";
  else status = "below";

  return { signal: "break_even", status, actualROAS, breakEvenROAS, ratio };
}
