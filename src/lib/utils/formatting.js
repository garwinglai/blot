/**
 * Format bytes to human-readable file size
 * @param {number} bytes - Size in bytes
 * @returns {string} Formatted size (e.g., "1.5 MB")
 */
export function formatFileSize(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i)) + " " + sizes[i];
}

/**
 * A count, shortened the common way: 842 · 1k · 1.5k · 18k · 491k · 1m · 2.5m · 10m.
 * Under 1,000 it is the number itself; 1,000 to 9,999 keeps one decimal of thousands; 10k up
 * drops the hundreds; 1m to 9.9m keeps one decimal of millions; 10m up drops the rest.
 * Estimates read as estimates this way, where 490,596 claims a precision nobody has.
 */
export function formatCount(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return "";
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  const trim = (x) => String(x).replace(/\.0$/, "");
  if (a < 1000) return `${sign}${a}`;
  if (a < 9950) return `${sign}${trim((Math.round(a / 100) / 10).toFixed(1))}k`;
  if (a < 999500) return `${sign}${Math.round(a / 1000)}k`;
  if (a < 9950000) return `${sign}${trim((Math.round(a / 100000) / 10).toFixed(1))}m`;
  return `${sign}${Math.round(a / 1000000)}m`;
}
