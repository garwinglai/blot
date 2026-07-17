/**
 * Feature flag for auto-building a new ad set's creatives on Apply.
 *
 * When Blot proposes an add_ad_set change that carries an `ads` list and the user
 * clicks Apply, this gate decides whether the app ALSO writes those ad boxes and
 * kicks off creative generation (spending image credits) via
 * /api/plans/[id]/build-ad-set-creatives. Default OFF so applying an add_ad_set
 * only updates the plan structure + targeting (no surprise credit spend) until
 * the loop is dogfooded; flip NEXT_PUBLIC_AD_SET_GENERATION=true to turn it on.
 * NEXT_PUBLIC_ so the client (ChatMessage apply handler) can read it too.
 */
export function adSetGenerationEnabled() {
  return process.env.NEXT_PUBLIC_AD_SET_GENERATION === "true";
}
