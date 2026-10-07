import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({ createMetaClient: () => ({ request }) }));
import { getAdAccountSpendingStatus } from "../read";

const account = (over) => ({ id: "act_1", account_status: 1, amount_spent: "250000", currency: "USD", ...over });

describe("getAdAccountSpendingStatus", () => {
  beforeEach(() => request.mockReset());

  it('spend_cap "0" means no limit, so the account can deliver', async () => {
    request.mockResolvedValue(account({ spend_cap: "0" }));
    const a = await getAdAccountSpendingStatus("t", "1");
    expect(a).toMatchObject({ spendCap: null, isSpendLimitReached: false, canDeliver: true, deliveryIssue: null });
  });

  it("a real limit that has been reached stops delivery", async () => {
    request.mockResolvedValue(account({ spend_cap: "200000" }));
    const a = await getAdAccountSpendingStatus("t", "1");
    expect(a).toMatchObject({ spendCap: 200000, isSpendLimitReached: true, canDeliver: false });
  });

  it("a limit with room left is fine", async () => {
    request.mockResolvedValue(account({ spend_cap: "900000" }));
    expect((await getAdAccountSpendingStatus("t", "1")).canDeliver).toBe(true);
  });
});
