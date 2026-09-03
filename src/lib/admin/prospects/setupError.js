/**
 * Telling "the migration has not been run" apart from a real failure.
 *
 * ⚠️ A MISSING TABLE AND A STALE POSTGREST CACHE PRODUCE THE SAME MESSAGE:
 * "Could not find the table 'public.x' in the schema cache". Supabase reloads
 * the cache on DDL, so in practice this nearly always means the migration was
 * not applied — but either way the fix is a person running SQL, not a retry.
 *
 * Without this the admin page dies with a Next.js runtime error and a stack
 * trace pointing at listStore.js:15, which says nothing about what to do. The
 * page catches SETUP_REQUIRED and prints the actual next step instead.
 */

export const SETUP_REQUIRED = "SETUP_REQUIRED";

/**
 * ⚠️ MATCHED ON CODES, NOT ON "does not exist". PostgREST uses PGRST205 for an
 * unknown table and PGRST204 for an unknown COLUMN; Postgres uses 42P01 and
 * 42703. A loose message match would also swallow "column ... does not exist"
 * from an unrelated typo and tell the user to run a migration that would not
 * fix it.
 */
export function isSetupError(error) {
  const code = error?.code;
  if (["PGRST205", "PGRST204", "42P01", "42703"].includes(code)) return true;
  return /Could not find the (table|column)/i.test(error?.message || "");
}

/** Throw a tagged error the page can recognise, or the original if it is real. */
export function raise(error, where) {
  const err = new Error(`${where}: ${error.message}`);
  if (isSetupError(error)) err.code = SETUP_REQUIRED;
  throw err;
}
