/**
 * The plan page's type, colour and spacing scale, in one place.
 *
 * ⚠️ FOUR SIZES, AND HIERARCHY COMES FROM POSITION AND COLOUR BEFORE IT COMES FROM SIZE. The
 * page had run to six sizes plus bolded fragments inside sentences, which reads as texture
 * rather than structure: three bolded numbers in one paragraph tell the eye everything is
 * important, which is the same as telling it nothing. Secondary text is now the SAME size as
 * body text and differs only in colour, so a row has two levels without a second measurement.
 *
 * ⚠️ ONE UPPERCASE STYLE, USED FOR ONE THING: the label at the left of a row or the head of a
 * column. It was doing double duty as a filled pill in two colours as well, so the same
 * treatment meant "column header" in one block and "category badge" in another.
 *
 * ⚠️ NEARLY MONOCHROME ON PURPOSE. Ink, slate and silver carry the whole page; amber appears on
 * exactly one label, and only when the budget will not clear learning. A plan is read once
 * before money is spent, so the one thing worth colouring is the one warning.
 */

/** The campaign's name. One per page. */
export const T_TITLE = "text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink";

/** The one sentence a section exists to say. At most one per section, and never bolded. */
export const T_STATEMENT = "text-[16px] leading-relaxed text-ink";

/** A section's name. */
export const T_HEADING = "text-[15px] font-semibold leading-snug tracking-[-0.005em] text-ink";

/** Body: the facts line, a section's note, a row's own words. */
export const T_ROW = "text-[13.5px] leading-relaxed text-ink";

/** The quiet half of a row. Same size as body, one step back in colour. */
export const T_SUB = "text-[13.5px] leading-relaxed text-slate";

/** A row's label or a column's head. The only uppercase on the page. */
export const T_LABEL = "text-[11.5px] font-medium uppercase tracking-[0.06em] text-slate";

/** The hairline every list divides its rows with. */
export const RULE = "border-silver/40";

/** Space between sections, and between a heading and its block. */
export const S_SECTION = "mt-10";
export const S_BLOCK = "mt-4";
