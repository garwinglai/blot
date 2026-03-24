/**
 * Update last_synced_at on an integration row, throttled to once per 60s.
 * Fire-and-forget — never blocks the request or throws.
 */
export function touchLastSynced(supabase, integration, throttleMs = 60_000) {
  const lastSynced = integration.last_synced_at ? new Date(integration.last_synced_at) : null;
  const now = new Date();

  if (lastSynced && now - lastSynced < throttleMs) return;

  supabase
    .from("user_integrations")
    .update({ last_synced_at: now.toISOString() })
    .eq("id", integration.id)
    .then(() => {})
    .catch((err) => console.warn("[touchLastSynced] Failed:", err.message));
}
