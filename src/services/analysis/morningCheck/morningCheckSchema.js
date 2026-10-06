/**
 * What the morning check returns: a note for the owner, what would differ from the
 * last full read, and whether today needs one.
 *
 * ⚠️ KEY ORDER IS THE THINKING ORDER. The note and the comparison come before the
 * decision so the decision follows from them (see project_analysis_one_verdict).
 * Putting "today's advice" first was tried (round 4) and made the check tunnel on the
 * top problem.
 *
 * NOT WIRED TO PRODUCTION YET. Used by the agent eval (scripts/agent-eval/) until it
 * shows the check misses nothing two full reads agree on. See project_lighter_agent_design.
 */

import { z } from "zod";

export const MorningCheckSchema = z.object({
  morning_note: z.string(),
  what_would_differ: z.string(), // what today's full read would say differently, or why nothing would
  full_read_needed: z.boolean(),
});
