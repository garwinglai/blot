/**
 * The plan page's type and spacing scale, in one place.
 *
 * ⚠️ EVERY SECTION USED TO PICK ITS OWN SIZES AND THE PAGE SHOWED IT. Headings ran at 12, 13,
 * 14.5 and 15px depending on which section wrote them; column labels at 10.5, 11 and 11.5;
 * body copy at 12, 12.5, 13, 13.5 and 14. None of it was a decision — each block was written
 * at a different time and reached for whatever looked right alone. Read down the page the
 * sizes read as noise, and nothing lines up with anything beside it.
 *
 * Six roles, one value each. A new section picks a role; it does not pick a number.
 */

/** The campaign's name. One per page. */
export const T_TITLE = "text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink";

/** The facts under the title, and any figure line that runs beside a heading. */
export const T_META = "text-[13.5px] leading-relaxed text-slate";

/**
 * The one sentence a section exists to say. At most one per section.
 *
 * ⚠️ IT ONLY WORKS IF IT IS ALONE. Three of these stacked is not emphasis, it is a wall, which
 * is what the Goal section had become: every sentence set at the same weight as the one that
 * mattered. The statement takes this; everything supporting it takes T_ROW.
 */
export const T_STATEMENT = "text-[16px] font-medium leading-relaxed text-ink";

/** A section's name. */
export const T_HEADING = "text-[15px] font-semibold leading-snug tracking-[-0.005em] text-ink";

/** The single line under a heading that says how to read the section. */
export const T_NOTE = "text-[13px] leading-relaxed text-slate";

/** A sentence the page wants read rather than scanned: a goal, a verdict, a finding. */
export const T_LEAD = "text-[15.5px] leading-relaxed text-ink";

/** Anything inside a table or a list: the row's own words. */
export const T_ROW = "text-[13.5px] leading-snug text-ink";

/** The quiet half of a row: a rate, a source, a band, a count. */
export const T_SUB = "text-[12px] leading-relaxed text-slate";

/** A column header, or any standing label above a group. */
export const T_LABEL = "text-[11px] font-medium uppercase tracking-[0.05em] text-slate";

/**
 * Space between sections. Generous on purpose: the page is read top to bottom once, before
 * spending money, and the sections are separate questions rather than a continuous argument.
 */
export const S_SECTION = "mt-10";

/** Space between a heading and the block under it. */
export const S_BLOCK = "mt-4";
