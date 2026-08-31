import { describe, it, expect, vi, beforeEach } from "vitest";

const from = vi.fn();
vi.mock("@/services/database/admin", () => ({ createAdminClient: () => ({ from }) }));

const { hasUsedTool, toolsUsed, countRecentRuns, publicRun, releaseRun, normalizeEmail, TOOLS } =
  await import("../freeToolStore");

/** A chainable stub that resolves to whatever the test hands it. */
function query(result) {
  const chain = {};
  for (const method of ["select", "eq", "in", "gte", "lt", "not", "order", "limit", "update"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn(async () => result);
  chain.then = (resolve) => Promise.resolve(result).then(resolve);
  Object.assign(chain, result);
  return chain;
}

beforeEach(() => from.mockReset());

describe("normalizeEmail", () => {
  /**
   * ⚠️ THE CAP IS CHECKED AGAINST THIS AND NOTHING ELSE. Without it "Sam@Acme.com"
   * and "sam@acme.com" are two different people to the cap and the same person to
   * the inbox, which is the wrong way round and gives anyone a free extra run for
   * the price of a capital letter.
   */
  it("lowercases and trims", () => {
    expect(normalizeEmail("  Sam@Acme.com ")).toBe("sam@acme.com");
    expect(normalizeEmail(null)).toBe("");
  });
});

describe("hasUsedTool", () => {
  it("counts a spent run as used", async () => {
    from.mockReturnValue(query({ count: 1, error: null }));
    expect(await hasUsedTool("sam@acme.com", "landing_page")).toBe(true);
  });

  it("lets a fresh address through", async () => {
    from.mockReturnValue(query({ count: 0, error: null }));
    expect(await hasUsedTool("sam@acme.com", "landing_page")).toBe(false);
  });

  /**
   * ⚠️ A PENDING RUN HAS COST US NOTHING AND TAUGHT THEM NOTHING, so it must not
   * burn the free go. Someone who submits and never opens the email would
   * otherwise be locked out of a tool they never actually got — a failure that
   * looks exactly like the product being broken.
   */
  it("only counts statuses where money was actually spent", async () => {
    const chain = query({ count: 0, error: null });
    from.mockReturnValue(chain);
    await hasUsedTool("sam@acme.com", "landing_page");
    expect(chain.in).toHaveBeenCalledWith("status", ["verified", "done", "failed"]);
  });

  /**
   * ⚠️ FAIL CLOSED. We could not verify the cap, so we treat it as reached. The
   * alternative is an uncapped public spend endpoint every time the database has
   * a bad minute.
   */
  it("treats a database error as 'already used'", async () => {
    from.mockReturnValue(query({ count: null, error: { message: "boom" } }));
    expect(await hasUsedTool("sam@acme.com", "landing_page")).toBe(true);
  });

  it("refuses a tool name it does not know", async () => {
    expect(await hasUsedTool("sam@acme.com", "nonsense")).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("refuses an empty address without querying", async () => {
    expect(await hasUsedTool("", "landing_page")).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });
});

describe("toolsUsed", () => {
  it("returns distinct tool names, never rows", async () => {
    from.mockReturnValue(query({ data: [{ tool: "ad" }, { tool: "ad" }, { tool: "campaign" }], error: null }));
    expect((await toolsUsed("sam@acme.com")).sort()).toEqual(["ad", "campaign"]);
  });

  it("degrades to an empty list on error rather than throwing", async () => {
    from.mockReturnValue(query({ data: null, error: { message: "boom" } }));
    expect(await toolsUsed("sam@acme.com")).toEqual([]);
  });
});

describe("countRecentRuns", () => {
  it("counts in Postgres with head:true, so nothing truncates at 1000 rows", async () => {
    const chain = query({ count: 7, error: null });
    from.mockReturnValue(chain);
    expect(await countRecentRuns("hash", 3600000)).toBe(7);
    expect(chain.select).toHaveBeenCalledWith("id", { count: "exact", head: true });
  });

  it("reports the caller as at the limit when it cannot check", async () => {
    from.mockReturnValue(query({ count: null, error: { message: "boom" } }));
    expect(await countRecentRuns("hash", 3600000)).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe("publicRun", () => {
  const row = {
    id: "run-1",
    tool: "ad",
    status: "done",
    email: "sam@acme.com",
    website_url: "https://acme.com",
    input: { objective: "sales" },
    result: { verdict: "ready" },
    created_at: "2026-08-30T00:00:00.000Z",
    // Everything below must never reach a browser.
    verify_token_hash: "deadbeef",
    ip_hash: "abc123",
    upload_path: "some/file.png",
    email_normalized: "sam@acme.com",
  };

  /**
   * ⚠️ THIS IS THE LEAK SURFACE. The report page is public and this object is
   * serialised straight into it, so a field added to the table and forgotten here
   * is a field published to anyone holding the link.
   */
  it("strips the credential, the rate-limit bucket and the upload path", () => {
    const out = publicRun(row);
    expect(out.verify_token_hash).toBeUndefined();
    expect(out.ip_hash).toBeUndefined();
    expect(out.upload_path).toBeUndefined();
    expect(out.email_normalized).toBeUndefined();
  });

  it("keeps what the report actually renders", () => {
    const out = publicRun(row);
    expect(out).toMatchObject({
      id: "run-1",
      tool: "ad",
      status: "done",
      email: "sam@acme.com",
      website_url: "https://acme.com",
      result: { verdict: "ready" },
    });
  });

  it("survives a null row", () => {
    expect(publicRun(null)).toBeNull();
  });
});

describe("releaseRun", () => {
  /**
   * ⚠️ THE POINT OF THIS FUNCTION. Closing the tab aborts the request; before
   * this existed that landed in failRun, and 'failed' counts against the cap — so
   * wandering off mid-analysis burned the one free go on that tool and produced
   * nothing. Back to 'pending' means the emailed link still works.
   */
  it("hands the run back to pending so its link works again", async () => {
    const chain = query({ error: null });
    from.mockReturnValue(chain);

    await releaseRun("run-1");

    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "pending", verified_at: null }),
    );
    expect(chain.eq).toHaveBeenCalledWith("id", "run-1");
  });

  /**
   * ⚠️ IT CANNOT REOPEN A FINISHED RUN. An abort that arrives after finishRun has
   * written the report must not reset it and hand out a second free analysis, so
   * the status predicate is in the WHERE clause rather than an `if` above it.
   */
  it("only releases a run it actually claimed", async () => {
    const chain = query({ error: null });
    from.mockReturnValue(chain);

    await releaseRun("run-1");

    expect(chain.eq).toHaveBeenCalledWith("status", "verified");
  });

  it("does nothing without an id", async () => {
    await releaseRun(null);
    expect(from).not.toHaveBeenCalled();
  });
});

describe("TOOLS", () => {
  it("is the closed set the routes validate against", () => {
    expect(TOOLS).toEqual(["landing_page", "ad", "campaign"]);
  });
});
