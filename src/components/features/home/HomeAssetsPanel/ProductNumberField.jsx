"use client";

import { NumpadInput } from "@/components/ui";
import { CELL_WRAPPER, FIELD_LABEL, NUM_INPUT } from "./productRowStyles";

/**
 * One economics cell in a product row — its caption (narrow card only), its
 * $ or % adornment, the value, and the number pad that opens on focus.
 *
 * The pad is here rather than in the row because all three of these fields want
 * it and none of the other cells do. Typing is untouched: the pad never takes
 * focus, so clicking 7 and pressing 7 are the same edit.
 */
export default function ProductNumberField({
  cell,
  label,
  title,
  prefix,
  suffix,
  width = "w-14",
  ...rest
}) {
  return (
    <label data-cell={cell} className={CELL_WRAPPER} title={title}>
      <span className={FIELD_LABEL}>{label}</span>
      {prefix && <span className="text-[11px] text-slate/40 select-none">{prefix}</span>}
      <NumpadInput aria-label={label} className={`${NUM_INPUT} ${width}`} {...rest} />
      {suffix && <span className="text-[11px] text-slate/40 select-none">{suffix}</span>}
    </label>
  );
}
