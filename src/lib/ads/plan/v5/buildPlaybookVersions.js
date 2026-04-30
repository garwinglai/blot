/**
 * Build the playbook_versions snapshot for v5 plan_data.
 *
 * Master doc Section 2: every plan freezes pinned playbook versions at
 * approval. The analyzer (Phase F) loads playbooks at the pinned version,
 * never the latest. Phase B writes the snapshot only.
 */

import { PINNED_PLAYBOOK_VERSIONS, PLAYBOOK_VERSION_KEYS } from "./playbookVersions.constants";

export function buildPlaybookVersions() {
  // Return a fresh object so callers can extend without mutating the frozen
  // constant. Order matches PLAYBOOK_VERSION_KEYS for determinism in tests.
  const out = {};
  for (const key of PLAYBOOK_VERSION_KEYS) {
    out[key] = PINNED_PLAYBOOK_VERSIONS[key];
  }
  return out;
}
