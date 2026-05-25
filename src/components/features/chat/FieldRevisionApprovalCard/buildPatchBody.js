/**
 * Map a field-revision field name + value to the cohort-drafts PATCH body.
 *
 * The PATCH endpoint takes { row_key, value }. Most copy fields live under
 * the `copy` row whose value is the full copy object; we send only the
 * relevant array slot and mergeCopy on the server keeps the rest.
 */
export function buildPatchBody(field, value) {
  if (field === "cta") return { row_key: "cta", value };
  if (field === "hook") return { row_key: "hook", value };
  if (field === "headline") {
    return { row_key: "copy", value: { headlines: [{ text: value, length: value.length }] } };
  }
  if (field === "primary_text") {
    return { row_key: "copy", value: { primary_texts: [{ text: value, length: value.length }] } };
  }
  if (field === "description") {
    return { row_key: "copy", value: { descriptions: [{ text: value, length: value.length }] } };
  }
  return { row_key: field, value };
}
