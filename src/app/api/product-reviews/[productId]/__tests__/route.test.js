import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock auth + supabase BEFORE importing the route.
const mockState = {
  user: { id: "u1" },
  authError: null,
  product: { id: "11111111-1111-1111-1111-111111111111", review_summary: { avg_rating: 4.5, count: 12, last_synced_at: "2026-05-20T00:00:00Z" } },
  productError: null,
  reviews: [
    { id: "r1", source: "shopify", rating: 5, body: "Great", reviewer_name: "Alice", reviewer_verified: true, reviewed_at: "2026-05-15", synced_at: "2026-05-20" },
    { id: "r2", source: "shopify", rating: 4, body: "Good", reviewer_name: "Bob", reviewer_verified: false, reviewed_at: "2026-05-10", synced_at: "2026-05-20" },
  ],
  reviewsError: null,
  reviewsCount: 2,
};

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({
    user: mockState.user,
    error: mockState.authError,
    supabase: {
      from(table) {
        if (table === "products") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: mockState.product, error: mockState.productError }),
                }),
              }),
            }),
          };
        }
        if (table === "product_reviews") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    range: () => Promise.resolve({ data: mockState.reviews, error: mockState.reviewsError, count: mockState.reviewsCount }),
                    eq: () => ({
                      range: () => Promise.resolve({ data: mockState.reviews.filter((r) => r.rating === 5), error: null, count: 1 }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return null;
      },
    },
  }),
}));

import { GET, POST } from "../route";

const VALID_UUID = "11111111-1111-1111-1111-111111111111";

function makeReq(url = `http://localhost/api/product-reviews/${VALID_UUID}`) {
  return new Request(url);
}

beforeEach(() => {
  mockState.authError = null;
  mockState.product = { id: VALID_UUID, review_summary: { avg_rating: 4.5, count: 12, last_synced_at: "2026-05-20T00:00:00Z" } };
  mockState.productError = null;
  mockState.reviews = [
    { id: "r1", source: "shopify", rating: 5, body: "Great", reviewer_name: "Alice", reviewer_verified: true, reviewed_at: "2026-05-15", synced_at: "2026-05-20" },
    { id: "r2", source: "shopify", rating: 4, body: "Good", reviewer_name: "Bob", reviewer_verified: false, reviewed_at: "2026-05-10", synced_at: "2026-05-20" },
  ];
  mockState.reviewsError = null;
  mockState.reviewsCount = 2;
});

describe("GET /api/product-reviews/[productId]", () => {
  it("returns 401 when not authenticated", async () => {
    mockState.authError = "unauth";
    mockState.user = null;
    const res = await GET(makeReq(), { params: Promise.resolve({ productId: VALID_UUID }) });
    expect(res.status).toBe(401);
    mockState.user = { id: "u1" }; // restore for other tests
  });

  it("returns empty for non-UUID product id (e.g. 'manual-123')", async () => {
    const res = await GET(makeReq(), { params: Promise.resolve({ productId: "manual-123" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reviews).toEqual([]);
    expect(body.summary).toBeNull();
    expect(body.count).toBe(0);
  });

  it("returns reviews + summary for a valid product", async () => {
    const res = await GET(makeReq(), { params: Promise.resolve({ productId: VALID_UUID }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reviews).toHaveLength(2);
    expect(body.summary.avg_rating).toBe(4.5);
    expect(body.count).toBe(2);
  });

  it("returns empty when product not found", async () => {
    mockState.product = null;
    const res = await GET(makeReq(), { params: Promise.resolve({ productId: VALID_UUID }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reviews).toEqual([]);
    expect(body.summary).toBeNull();
  });
});

describe("POST /api/product-reviews/[productId]", () => {
  it("returns 401 when not authenticated", async () => {
    mockState.authError = "unauth";
    mockState.user = null;
    const res = await POST(makeReq(), { params: Promise.resolve({ productId: VALID_UUID }) });
    expect(res.status).toBe(401);
    mockState.user = { id: "u1" };
  });

  it("returns 400 for invalid product id", async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ productId: "not-uuid" }) });
    expect(res.status).toBe(400);
  });

  it("returns 501 stub for valid product (sync not yet wired)", async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ productId: VALID_UUID }) });
    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.synced).toBe(false);
    expect(body.reason).toBe("not_yet_implemented");
  });

  it("returns 404 when product not found", async () => {
    mockState.product = null;
    const res = await POST(makeReq(), { params: Promise.resolve({ productId: VALID_UUID }) });
    expect(res.status).toBe(404);
  });
});
