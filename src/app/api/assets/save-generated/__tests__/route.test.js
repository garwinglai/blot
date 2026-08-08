import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const VALID_MSG_ID = "11111111-1111-1111-1111-111111111111";
const VALID_USER_ID = "22222222-2222-2222-2222-222222222222";
const VALID_CONVO_ID = "33333333-3333-3333-3333-333333333333";

// ── Mock state ───────────────────────────────────────────────────────────

const mockState = {
  user: { id: VALID_USER_ID },
  authError: null,
  message: null,        // chat_messages row
  messageError: null,
  conversation: null,   // conversations row
  convoError: null,
  existingAsset: null,  // pre-saved asset (for idempotent path)
  uploadError: null,
  signError: null,
  insertError: null,
  storageRemoveCalls: [],
  inserts: [],
  messageUpdates: [],
  signedUrl: "https://signed.example.com/x.png",
};

// Mock fetch — used by the route to download the source image.
function _mockFetchOk({ bytes = 256, mime = "image/png" } = {}) {
  const buffer = new ArrayBuffer(bytes);
  return {
    ok: true,
    status: 200,
    headers: new Map([
      ["content-type", mime],
      ["content-length", String(bytes)],
    ]),
    arrayBuffer: async () => buffer,
  };
}

// Some headers in production code use `headers.get(name)` — node-fetch's
// Headers and a Map share `get`. We'll match that interface.
function _withHeadersGetter(res) {
  const map = res.headers;
  res.headers = {
    get: (k) => map.get(k.toLowerCase()) ?? map.get(k) ?? null,
  };
  return res;
}

let globalFetchOverride = null;
const origFetch = globalThis.fetch;

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({
    user: mockState.user,
    error: mockState.authError,
    supabase: makeMockSupabase(),
  }),
}));

vi.mock("@/lib/utils/filename", () => ({
  sanitizeFilename: (s) => (s || "image.png").replace(/[^a-z0-9._-]/gi, "_"),
  getUniqueFilename: async (_supabase, _userId, name) => ({ filename: name, wasRenamed: false }),
}));

function makeMockSupabase() {
  return {
    from(table) {
      const builder = {
        _selectCols: null,
        _filters: [],
        select(cols) { this._selectCols = cols; return this; },
        eq(col, val) { this._filters.push({ col, val }); return this; },
        maybeSingle: async () => {
          if (table === "chat_messages") {
            return { data: mockState.message, error: mockState.messageError };
          }
          if (table === "conversations") {
            return { data: mockState.conversation, error: mockState.convoError };
          }
          if (table === "assets") {
            return { data: mockState.existingAsset, error: null };
          }
          return { data: null, error: null };
        },
        insert(row) {
          mockState.inserts.push({ table, row });
          return {
            select() {
              return {
                single: async () => {
                  if (mockState.insertError) {
                    return { data: null, error: mockState.insertError };
                  }
                  return {
                    data: { ...row, id: "new-asset-id" },
                    error: null,
                  };
                },
              };
            },
          };
        },
        update(patch) {
          mockState.messageUpdates.push({ table, patch });
          // Chainable + awaitable: the message update filters on one column, the
          // conversation update filters on two (id + user_id).
          const result = { data: null, error: null };
          const chain = {
            eq: () => chain,
            then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
          };
          return chain;
        },
      };
      return builder;
    },
    storage: {
      from() {
        return {
          upload: async () => ({ data: null, error: mockState.uploadError }),
          createSignedUrl: async () => {
            if (mockState.signError) return { data: null, error: mockState.signError };
            return { data: { signedUrl: mockState.signedUrl }, error: null };
          },
          remove: async (paths) => {
            mockState.storageRemoveCalls.push(paths);
            return { data: null, error: null };
          },
        };
      },
    },
  };
}

import { POST } from "../route";

// ── Setup / teardown ─────────────────────────────────────────────────────

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});

  mockState.user = { id: VALID_USER_ID };
  mockState.authError = null;
  mockState.message = {
    id: VALID_MSG_ID,
    conversation_id: VALID_CONVO_ID,
    metadata: {
      generated_images: [
        {
          id: "gen-1",
          url: "https://source.example.com/gen-1.png",
          derivation_type: "bg_removed",
          source_asset_id: null,
          saved_to_asset_id: null,
          generated_at: "2026-05-22T00:00:00Z",
        },
      ],
    },
  };
  mockState.messageError = null;
  mockState.conversation = { id: VALID_CONVO_ID, user_id: VALID_USER_ID };
  mockState.convoError = null;
  mockState.existingAsset = null;
  mockState.uploadError = null;
  mockState.signError = null;
  mockState.insertError = null;
  mockState.inserts = [];
  mockState.messageUpdates = [];
  mockState.storageRemoveCalls = [];
  mockState.signedUrl = "https://signed.example.com/x.png";

  globalFetchOverride = _withHeadersGetter(_mockFetchOk({ bytes: 1024, mime: "image/png" }));
  globalThis.fetch = vi.fn(async () => globalFetchOverride);
});

afterEach(() => {
  globalThis.fetch = origFetch;
  vi.restoreAllMocks();
});

function makeReq(body) {
  return new Request("http://localhost/api/assets/save-generated", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const baseBody = () => ({
  message_id: VALID_MSG_ID,
  entry_id: "gen-1",
  url: "https://source.example.com/gen-1.png",
  derivation_type: "bg_removed",
});

// ── Input validation ─────────────────────────────────────────────────────

describe("POST /api/assets/save-generated — input validation", () => {
  it("401 when unauthenticated", async () => {
    mockState.user = null;
    mockState.authError = "unauth";
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(401);
  });

  it("400 for invalid message_id", async () => {
    const res = await POST(makeReq({ ...baseBody(), message_id: "not-uuid" }));
    expect(res.status).toBe(400);
  });

  it("400 for missing entry_id", async () => {
    const res = await POST(makeReq({ ...baseBody(), entry_id: null }));
    expect(res.status).toBe(400);
  });

  it("400 for non-http url", async () => {
    const res = await POST(makeReq({ ...baseBody(), url: "ftp://x" }));
    expect(res.status).toBe(400);
  });

  it("400 for bad source_asset_id format", async () => {
    const res = await POST(makeReq({ ...baseBody(), source_asset_id: "not-uuid" }));
    expect(res.status).toBe(400);
  });
});

// ── Ownership ────────────────────────────────────────────────────────────

describe("POST /api/assets/save-generated — ownership", () => {
  it("404 when message not found", async () => {
    mockState.message = null;
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(404);
  });

  it("403 when conversation does not belong to user", async () => {
    mockState.conversation = null;
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(403);
  });

  it("404 when envelope entry not found on message", async () => {
    const res = await POST(makeReq({ ...baseBody(), entry_id: "does-not-exist" }));
    expect(res.status).toBe(404);
  });
});

// ── Happy path ───────────────────────────────────────────────────────────

describe("POST /api/assets/save-generated — happy path", () => {
  it("downloads source, uploads to storage, inserts asset, updates envelope", async () => {
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.asset).toBeDefined();
    expect(body.asset.id).toBe("new-asset-id");
    expect(body.asset.url).toBe(mockState.signedUrl);

    // Asset insert
    const assetInsert = mockState.inserts.find((i) => i.table === "assets");
    expect(assetInsert).toBeDefined();
    expect(assetInsert.row.user_id).toBe(VALID_USER_ID);
    expect(assetInsert.row.mime_type).toBe("image/png");
    expect(assetInsert.row.description).toMatch(/bg_removed/);

    // Envelope update
    const msgUpdate = mockState.messageUpdates.find((u) => u.table === "chat_messages");
    expect(msgUpdate).toBeDefined();
    const updatedEnvelope = msgUpdate.patch.metadata.generated_images;
    expect(updatedEnvelope[0].saved_to_asset_id).toBe("new-asset-id");
  });

  // The image only becomes bindable at build time once it is a library asset,
  // and saving is the moment that happens. Without this, build_campaign drops
  // the reference and generates a second, different image for the ad.
  it("registers the saved asset on the conversation's shared set", async () => {
    await POST(makeReq(baseBody()));
    const convoUpdate = mockState.messageUpdates.find((u) => u.table === "conversations");
    expect(convoUpdate).toBeDefined();
    expect(convoUpdate.patch.metadata.shared_asset_ids).toEqual(["new-asset-id"]);
  });

  it("records the literal model instruction when the entry carries one", async () => {
    mockState.message.metadata.generated_images[0].prompt = "make it pop";
    mockState.message.metadata.generated_images[0].generation_prompt = "replicate exactly, swap the product";
    await POST(makeReq(baseBody()));
    const assetInsert = mockState.inserts.find((i) => i.table === "assets");
    expect(assetInsert.row.generation_prompt).toBe("replicate exactly, swap the product");
  });

  it("idempotent: returns existing asset when entry already saved", async () => {
    mockState.message.metadata.generated_images[0].saved_to_asset_id = "already-saved-id";
    mockState.existingAsset = { id: "already-saved-id", user_id: VALID_USER_ID };

    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.alreadySaved).toBe(true);
    expect(body.asset.id).toBe("already-saved-id");
    // No new storage upload should happen
    expect(mockState.inserts).toHaveLength(0);
  });
});

// ── replace_saved (the Canvas "Update creative" re-save) ─────────────────
//
// The bug this guards: save the card, THEN edit it in the Canvas and commit.
// The entry still carried the pre-edit asset id, so the idempotent branch handed
// that asset straight back and the edited pixels never reached the library — with
// no way to retry, because a saved card shows a badge instead of a Save button.

describe("POST /api/assets/save-generated — replace_saved", () => {
  beforeEach(() => {
    mockState.message.metadata.generated_images[0].saved_to_asset_id = "pre-edit-id";
    mockState.existingAsset = { id: "pre-edit-id", user_id: VALID_USER_ID };
  });

  it("saves the edited pixels as a new asset instead of returning the old one", async () => {
    const res = await POST(makeReq({ ...baseBody(), replace_saved: true }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.alreadySaved).toBeUndefined();
    expect(body.asset.id).toBe("new-asset-id");
    expect(mockState.inserts.find((i) => i.table === "assets")).toBeDefined();
  });

  it("parents the new asset to the one it replaces", async () => {
    await POST(makeReq({ ...baseBody(), replace_saved: true }));
    const assetInsert = mockState.inserts.find((i) => i.table === "assets");
    expect(assetInsert.row.generation_source_asset_id).toBe("pre-edit-id");
  });

  it("re-points the envelope entry at the new asset", async () => {
    await POST(makeReq({ ...baseBody(), replace_saved: true }));
    const msgUpdate = mockState.messageUpdates.find((u) => u.table === "chat_messages");
    expect(msgUpdate.patch.metadata.generated_images[0].saved_to_asset_id).toBe("new-asset-id");
  });

  // Non-destructive on purpose: the old asset may already be bound into an ad,
  // so its bytes must not change under a live creative.
  it("leaves the replaced asset alone", async () => {
    await POST(makeReq({ ...baseBody(), replace_saved: true }));
    expect(mockState.storageRemoveCalls).toHaveLength(0);
    const assetUpdate = mockState.messageUpdates.find((u) => u.table === "assets");
    expect(assetUpdate).toBeUndefined();
  });

  // A plain first-time save is unaffected: nothing to replace, so the entry's own
  // source_asset_id stays the parent.
  it("keeps the entry's own source as parent when there is nothing to replace", async () => {
    mockState.message.metadata.generated_images[0].saved_to_asset_id = null;
    mockState.message.metadata.generated_images[0].source_asset_id = "original-src";
    await POST(makeReq({ ...baseBody(), replace_saved: true, source_asset_id: null }));
    const assetInsert = mockState.inserts.find((i) => i.table === "assets");
    expect(assetInsert.row.generation_source_asset_id).toBe("original-src");
  });
});

// ── Source fetch failures ────────────────────────────────────────────────

describe("POST /api/assets/save-generated — source fetch", () => {
  it("502 when source URL returns non-2xx", async () => {
    globalFetchOverride = _withHeadersGetter({
      ok: false, status: 404,
      headers: new Map(),
      arrayBuffer: async () => new ArrayBuffer(0),
    });
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(502);
  });

  it("415 when source mime type is not allowed", async () => {
    globalFetchOverride = _withHeadersGetter(_mockFetchOk({ bytes: 256, mime: "application/pdf" }));
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(415);
  });

  it("413 when source content-length exceeds 15MB", async () => {
    globalFetchOverride = _withHeadersGetter({
      ok: true, status: 200,
      headers: new Map([
        ["content-type", "image/png"],
        ["content-length", String(20 * 1024 * 1024)],
      ]),
      arrayBuffer: async () => new ArrayBuffer(100),
    });
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(413);
  });
});

// ── Storage failure cleanup ──────────────────────────────────────────────

describe("POST /api/assets/save-generated — failure cleanup", () => {
  it("removes uploaded storage object when DB insert fails", async () => {
    mockState.insertError = { message: "rls violation" };
    const res = await POST(makeReq(baseBody()));
    expect(res.status).toBe(500);
    expect(mockState.storageRemoveCalls.length).toBeGreaterThan(0);
  });
});

