/**
 * One turn of the product step: save what the owner answered, read the product again, and
 * keep asking for what is still missing, or close the step so research runs.
 */
import { deriveProductGaps, persistProductCheck } from "./research/productCheck";

export async function checkProduct({ io, check, productId, intake, verified, wentAhead, emitSSE, loadProduct, saveFacts, nowIso }) {
  const { supabase, userId } = io;
  if (check?.gaps?.length) await saveFacts({ supabase, userId, productId, gaps: check.gaps, verified });
  try {
    emitSSE?.({ type: "thinking", step: "Checking your product details..." });
  } catch { /* the stream may already be closed */ }
  const row = await loadProduct({ supabase, userId, productId }).catch(() => null);
  const gaps = deriveProductGaps(row, intake);
  // Going ahead covers what they were asked, not a detail this read has only just found.
  const asked = new Set((check?.gaps || []).map((g) => g.id));
  const record = await persistProductCheck({ ...io, productId, intake, gaps, wentAhead: wentAhead && gaps.every((g) => asked.has(g.id)), nowIso });
  const still = new Set(gaps.map((g) => g.id));
  return { check: record, intake, closedGaps: (check?.gaps || []).filter((g) => !still.has(g.id)).map((g) => g.label) };
}
