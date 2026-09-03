/**
 * How the four outreach checkboxes relate to each other.
 *
 * There is a general `contacted` flag AND three channel flags, which can
 * contradict each other unless something keeps them coherent:
 *
 *   - Ticking a channel means you contacted them, so `contacted` follows
 *     automatically. Making someone tick two boxes to record one DM is the kind
 *     of tax that stops a worklist getting used.
 *   - Un-ticking `contacted` means "I have not reached out", so the channels
 *     AND `replied` clear with it. Leaving "contacted on LinkedIn" or "they
 *     replied" set under "not contacted" is a state nobody can read.
 *   - Ticking `replied` implies you messaged them, so `contacted` follows too.
 *     You cannot get an answer to a message you never sent.
 *   - Un-ticking a single channel leaves `contacted` alone. You may have
 *     reached them by email; only the channel record was wrong.
 *
 * Pure on purpose — this is the whole rule, and it is worth testing without a
 * database in the way.
 */

export const CHANNELS = ["linkedin", "instagram", "tiktok"];
const COL = (c) => `contacted_${c}`;

/**
 * @param {Object} row — current contact columns
 * @param {string} field — "contacted" | "contacted_linkedin" | ...
 * @param {boolean} value
 * @returns {Object} the columns to write (only what changes, plus contacted_at)
 */
export function nextContactState(row, field, value) {
  const now = new Date().toISOString();

  if (field === "contacted") {
    if (value) return { contacted: true, contacted_at: row.contacted_at || now };
    // Clearing the flag clears where, too.
    return {
      contacted: false,
      contacted_at: null,
      replied: false,
      replied_at: null,
      ...Object.fromEntries(CHANNELS.map((c) => [COL(c), false])),
    };
  }

  const patch = { [field]: value };
  // Stamp when they answered, so response TIME stays measurable later.
  if (field === "replied") patch.replied_at = value ? (row.replied_at || now) : null;
  if (value && !row.contacted) {
    patch.contacted = true;
    patch.contacted_at = row.contacted_at || now;
  }
  return patch;
}

/** Guard for the API: only these columns may ever be written by a checkbox. */
export const CONTACT_FIELDS = new Set(["contacted", "replied", ...CHANNELS.map(COL)]);
