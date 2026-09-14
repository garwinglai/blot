import { describe, it, expect } from "vitest";
import { resolveAdAccount } from "../resolveAdAccount";

/**
 * Meta integration is one `user_integrations` row per connected ad account.
 * A query ending in `.single()` or `.maybeSingle()` errors on more than one
 * row, and a caller that destructures only `{ data }` swallows that error
 * and reads the result as "not connected" — silently, with nothing logged.
 * This trap has recurred in this codebase (launch pickers, the strategist's
 * pixel context, `loadPastMetaAdSets`).
 */

/** A Supabase double for the ordered multi-row read rowsForUser performs. */
function sb(rows, { error = null } = {}) {
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    order: (() => {
      let n = 0;
      return () => {
        n += 1;
        // rowsForUser chains two .order() calls; resolve on the second.
        return n >= 2 ? Promise.resolve({ data: rows, error }) : api;
      };
    })(),
  };
  return api;
}

const row = (id, over = {}) => ({
  id: `row-${id}`,
  ad_account_id: id,
  access_token: "tok",
  metadata: { ad_account_name: `${id} name` },
  ...over,
});

const ARGS = { userId: "u1" };

describe("resolveAdAccount", () => {
  it("uses the only account without asking", () => {
    const one = row("act_1");
    return resolveAdAccount({ ...ARGS, supabase: sb([one]) }).then((r) => {
      expect(r.integration.ad_account_id).toBe("act_1");
      expect(r.needsChoice).toBe(false);
      expect(r.reason).toBe("only_account");
    });
  });

  // Two rows must produce either a settled account or an explicit request to
  // choose — never nothing.
  it("does not read as disconnected when the owner has two accounts", async () => {
    const r = await resolveAdAccount({ ...ARGS, supabase: sb([row("act_1"), row("act_2")]) });
    expect(r.accounts).toHaveLength(2);
    expect(r.reason).not.toBe("not_connected");
  });

  it("asks rather than guessing when several accounts and no default", async () => {
    // ⚠️ Picking the first row means planning one business's campaign off another
    // business's numbers. Those numbers look completely real, which is what makes
    // guessing worse than returning nothing.
    const r = await resolveAdAccount({ ...ARGS, supabase: sb([row("act_1"), row("act_2")]) });
    expect(r.integration).toBeNull();
    expect(r.needsChoice).toBe(true);
    expect(r.reason).toBe("multiple_unchosen");
    expect(r.accounts.map((a) => a.id)).toEqual(["act_1", "act_2"]);
  });

  it("uses the account this conversation already chose, and stops asking", async () => {
    // A pin from this conversation resolves without touching the account-wide default.
    const r = await resolveAdAccount({
      ...ARGS, supabase: sb([row("act_1"), row("act_2")]), preferredAdAccountId: "act_2",
    });
    expect(r.integration.ad_account_id).toBe("act_2");
    expect(r.needsChoice).toBe(false);
    expect(r.reason).toBe("pinned");
  });

  it("refuses to substitute when a pinned account is gone", async () => {
    // ⚠️ Silently falling back would read a different business's history under the name
    // of the campaign the owner pinned. Ask again instead.
    const r = await resolveAdAccount({
      ...ARGS, supabase: sb([row("act_1"), row("act_2")]), preferredAdAccountId: "act_gone",
    });
    expect(r.integration).toBeNull();
    expect(r.needsChoice).toBe(true);
    expect(r.reason).toBe("pinned_account_missing");
  });

  it("ignores rows that cannot actually be used", async () => {
    // A row with no ad account or no token is not a choice worth offering.
    const rows = [
      row("act_1", { access_token: null }),
      { id: "x", ad_account_id: null, access_token: "tok", metadata: {} },
      row("act_good"),
    ];
    const r = await resolveAdAccount({ ...ARGS, supabase: sb(rows) });
    expect(r.integration.ad_account_id).toBe("act_good");
    expect(r.accounts).toHaveLength(1);
  });

  it("names the accounts so a picker can render them", async () => {
    const r = await resolveAdAccount({ ...ARGS, supabase: sb([row("act_1"), row("act_2")]) });
    // ⚠️ `id` + `name`, matching AdAccountSelectionChoice, which reads account.id and
    // account.name. Matching the existing card is what makes this reuse, not a rebuild.
    expect(r.accounts[0]).toEqual({ id: "act_1", name: "act_1 name", currency: null });
  });

  it("reports no connection and a read failure differently", async () => {
    expect((await resolveAdAccount({ ...ARGS, supabase: sb([]) })).reason).toBe("not_connected");
    expect((await resolveAdAccount({ ...ARGS, supabase: sb(null, { error: { message: "x" } }) })).reason)
      .toBe("read_failed");
    expect((await resolveAdAccount({})).reason).toBe("missing_args");
  });
});

// Once one account is marked default, the owner is asked once, not every campaign.
describe("the account-wide default", () => {
  const rows = (over = {}) => [
    { id: "r1", ad_account_id: "act_1", access_token: "t", metadata: over.r1 || {}, created_at: "2026-01-01" },
    { id: "r2", ad_account_id: "act_2", access_token: "t", metadata: over.r2 || {}, created_at: "2026-01-02" },
  ];

  it("stops asking once one is marked", async () => {
    const out = await resolveAdAccount({
      supabase: sb(rows({ r2: { is_default_ad_account: true } })), userId: "u1",
    });
    expect(out.needsChoice).toBe(false);
    expect(out.integration.ad_account_id).toBe("act_2");
    expect(out.reason).toBe("account_default");
  });

  it("still asks when nothing is marked", async () => {
    const out = await resolveAdAccount({ supabase: sb(rows()), userId: "u1" });
    expect(out.needsChoice).toBe(true);
    expect(out.reason).toBe("multiple_unchosen");
  });

  // A per-campaign pin is a decision about this work, and it outranks the default.
  it("is beaten by a pin on this campaign", async () => {
    const out = await resolveAdAccount({
      supabase: sb(rows({ r2: { is_default_ad_account: true } })),
      userId: "u1", preferredAdAccountId: "act_1",
    });
    expect(out.integration.ad_account_id).toBe("act_1");
    expect(out.reason).toBe("pinned");
  });
});
