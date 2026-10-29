/** PATCH one analysis_ledger row (see /api/analysis-ledger). Throws the route's message on failure. */
export async function patchLedger(body) {
  const res = await fetch("/api/analysis-ledger", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed");
  // A finished task or a saved number changes the read, so the Reanalyze button nudges.
  if (data?.suggests_reanalysis && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("blot:campaign-health-dirty", { detail: { suggests_reanalysis: true } }));
  }
  return data;
}
