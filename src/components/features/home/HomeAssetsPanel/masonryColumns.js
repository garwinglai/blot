/**
 * How many masonry columns fit a panel this wide (content box, padding excluded).
 *
 * Four is the ceiling, so the default panel width reads the same on every
 * monitor. The skeleton's container queries in HomeAssetsPanelContent use the
 * same 300 / 440 / 600 breakpoints, so keep them in step.
 */
export function columnCountFor(width) {
  if (width >= 600) return 4;
  if (width >= 440) return 3;
  if (width >= 300) return 2;
  return 1;
}

/**
 * Deal items into columns like cards around a table: the first to column one,
 * the second to column two, and so on. A newest-first list then reads left to
 * right, row by row, instead of down the first column.
 */
export function dealIntoColumns(items, count) {
  const columns = Array.from({ length: Math.max(1, count) }, () => []);
  items.forEach((item, i) => columns[i % columns.length].push(item));
  return columns;
}
