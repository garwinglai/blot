/**
 * Who is signed in — and, separately, whether we could even ask.
 *
 * ⚠️ MIDDLEWARE COULD NOT TELL THOSE APART. `supabase.auth.getUser()` answers an
 * unreachable auth service exactly the way it answers a genuine sign-out: a null
 * user, with the reason tucked inside an `AuthRetryableFetchError`. So a
 * momentary DNS or connectivity failure bounced a perfectly valid session to the
 * sign-in page reading "You were signed out" — sending someone to look for a
 * password problem they do not have — and the only trace in the log was a stack
 * of auth-js internals.
 *
 * ⚠️ IT ALSO COULD NOT SURVIVE ONE. `_getUser` re-throws anything it does not
 * classify as an AuthError, and nothing here caught it. An uncaught throw in
 * middleware is a 500 on EVERY page, because the matcher covers everything.
 *
 * FAIL-CLOSED BY DESIGN: an unreachable auth service still yields no user, so a
 * guarded page is never served to a request we could not verify. The only thing
 * that changes is what we tell the person, and what we write to the log.
 *
 * @param {Object} supabase — a server client
 * @returns {Promise<{user: Object|null, unavailable: boolean}>}
 */
export async function readSessionUser(supabase) {
  try {
    const { data, error } = await supabase.auth.getUser();
    const user = data?.user ?? null;
    if (user || !error) return { user, unavailable: false };

    // status 0 is auth-js's marker for "the fetch itself threw" — no response
    // ever came back. A real 401/403 carries a status and means signed out,
    // which is a different answer and must keep its current behaviour.
    const unavailable = error.status === 0 || error.name === "AuthRetryableFetchError";
    if (unavailable) logUnreachable(error);
    return { user: null, unavailable };
  } catch (err) {
    logUnreachable(err);
    return { user: null, unavailable: true };
  }
}

function logUnreachable(error) {
  /**
   * ⚠️ THE CAUSE IS USUALLY ALREADY GONE BY THE TIME WE SEE IT. auth-js does
   * `throw new AuthRetryableFetchError(_getErrorMessage(e), 0)`, keeping the
   * message ("fetch failed") and dropping the `cause` that says WHY — the
   * ENOTFOUND / ECONNREFUSED / certificate code. It console.errors the raw
   * error one line earlier, so that stack above this line is where the real
   * detail lives, if there is any. We read the cause anyway for the paths that
   * do preserve it.
   */
  const detail = error?.cause?.code || error?.cause?.message || error?.message || "unknown";
  console.error(
    `[auth] Could not reach Supabase (${detail}). Treating this request as signed out — `
    + "the session cookie is untouched, so a reload once the connection is back will restore it.",
  );
}
