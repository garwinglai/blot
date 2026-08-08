/**
 * Filename utilities for sanitizing and generating unique filenames
 */

const MAX_BASE_LENGTH = 60;

/**
 * Sanitize a bare file name (no extension) down to something safe to use as a
 * storage object key. Supabase Storage rejects keys containing characters like
 * "|", "#" or "%", so any name sourced from outside — a scraped page title, a
 * Shopify product name, an ad headline — has to come through here first.
 *
 * @param {string} name - The raw base name
 * @returns {string} Safe base name, never empty
 */
export function sanitizeFilenameBase(name) {
  const sanitized = String(name ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9\-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, MAX_BASE_LENGTH)
    // The slice can leave a trailing underscore behind.
    .replace(/_$/, "");

  return sanitized || "asset";
}

/**
 * Sanitize filename: preserve extension, replace special chars with underscores
 * @param {string} filename - The original filename
 * @returns {string} Sanitized filename
 */
export function sanitizeFilename(filename) {
  const lastDot = filename.lastIndexOf(".");
  const name = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";

  return sanitizeFilenameBase(name) + ext.toLowerCase();
}

/**
 * Get a unique filename by checking existing assets and adding _2, _3, etc.
 * If filename already has a suffix (e.g., sc_1_2), strips it to find the root (sc_1)
 * and increments from the highest existing suffix.
 *
 * @param {object} supabase - Supabase client
 * @param {string} userId - User ID
 * @param {string} filename - The filename to check
 * @param {string} [excludeId] - Optional asset ID to exclude from duplicate check (for renames)
 * @returns {Promise<{filename: string, wasRenamed: boolean}>}
 */
export async function getUniqueFilename(supabase, userId, filename, excludeId) {
  const lastDot = filename.lastIndexOf(".");
  const nameWithoutExt = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";

  // Check if name already ends with _N pattern and extract root
  const existingSuffixMatch = nameWithoutExt.match(/^(.+)_(\d+)$/);
  const rootName = existingSuffixMatch ? existingSuffixMatch[1] : nameWithoutExt;

  // Check for existing files with this root name (excluding current asset if provided)
  let query = supabase
    .from("assets")
    .select("file_name")
    .eq("user_id", userId)
    .like("file_name", `${rootName}%${ext}`)
    .order("file_name", { ascending: false });

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data: existing } = await query;

  if (!existing || existing.length === 0) {
    return { filename, wasRenamed: false };
  }

  // Check if exact match exists
  const exactMatch = existing.find((a) => a.file_name === filename);
  if (!exactMatch) {
    return { filename, wasRenamed: false };
  }

  // Find highest existing suffix number for this root
  const suffixPattern = new RegExp(
    `^${rootName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:_(\\d+))?${ext.replace(/\./g, "\\.")}$`
  );
  let maxSuffix = 1;

  for (const asset of existing) {
    const match = asset.file_name.match(suffixPattern);
    if (match) {
      const suffix = match[1] ? parseInt(match[1], 10) : 1;
      maxSuffix = Math.max(maxSuffix, suffix);
    }
  }

  const newFilename = `${rootName}_${maxSuffix + 1}${ext}`;
  return { filename: newFilename, wasRenamed: true };
}
