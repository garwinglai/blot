/**
 * Shared sizing for the "click an image to enlarge" modals — the asset library
 * card and the plan's ad creative field. Both read the same numbers so the
 * enlarge experience is identical wherever you click.
 *
 * The modal is a fixed 90% of the viewport and the details footer is a fixed
 * height (not a max-height), which leaves the media pane the same size on every
 * image. A long generation prompt scrolls inside the footer instead of shrinking
 * the picture.
 */
export const PREVIEW_MODAL_HEIGHT = "h-[90vh]";
export const PREVIEW_FOOTER_HEIGHT = "h-[19vh]";
