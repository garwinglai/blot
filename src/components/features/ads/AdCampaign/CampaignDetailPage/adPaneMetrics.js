/**
 * How wide an ad's preview is drawn, and how wide the panel around it has to be.
 *
 * One place for both, because two surfaces draw the preview (the draft builder's
 * ad pane and the Setup tab's live ad) and the workspace sizes the campaign panel
 * from the same numbers. They used to be a literal repeated in each file, so the
 * panel's width and the preview's width were set by two people who never met.
 */

/**
 * The preview is a share of the pane it sits in, not a fixed width, so it grows
 * and shrinks as the owner resizes the workspace. Floored so it never collapses,
 * and capped at the size it is drawn for — a Meta feed ad on a phone.
 *
 * ⚠️ The share is what decides whether the cap is ever reached. `cqw` measures the
 * pane, not the window, and the pane is already short of the panel by a structure
 * rail. At 32% the preview topped out at 257px in a panel opened on a 1512px
 * screen, so the one surface that exists to show the owner their ad never drew it
 * at full size. 41% is the share that lands it on the cap in a panel opened at
 * PLAN_PANEL_PX, and still leaves the copy fields ~420px beside it.
 */
export const AD_PREVIEW_MIN_PX = 220;
export const AD_PREVIEW_MAX_PX = 340;
export const AD_PREVIEW_SHARE_CQW = 41;
export const AD_PREVIEW_WIDTH = `clamp(${AD_PREVIEW_MIN_PX}px, ${AD_PREVIEW_SHARE_CQW}cqw, ${AD_PREVIEW_MAX_PX}px)`;

/** The pane width the preview reaches its full size at: 340px is 41% of 829px. */
export const AD_PANE_PX = Math.round(AD_PREVIEW_MAX_PX / (AD_PREVIEW_SHARE_CQW / 100));

/**
 * What stands between the panel's edge and that pane: the builder's structure rail
 * at the width it opens (see useRailWidth's DEFAULT_W), its drag handle, the
 * campaign detail's own inset, and the panel's right border.
 */
const AD_PANE_CHROME_PX = 176 + 12 + 24 + 1;

/**
 * The width a campaign panel opens at, and the width it stops growing at: enough
 * for the ad pane, and nothing beyond it, so a wide window spends the rest on the
 * chat rather than on a panel with a column of air down the middle.
 */
export const PLAN_PANEL_PX = AD_PANE_PX + AD_PANE_CHROME_PX;
