import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ THE CLEANUP IS THE HALF THAT FAILS SILENTLY, so it is the half most of these tests are about.
 * A row that will not delete is loud. A blob left behind when its row goes is not: nothing walks the
 * page-shots bucket, so an orphan created once is an orphan forever, and storage grows with no
 * symptom until a bill. Every path that removes an audit has to remove its pictures.
 */

const renderFullPage = vi.fn();
vi.mock("../imageBytes", async (orig) => ({
  ...(await orig()),
  renderFullPage: (...a) => renderFullPage(...a),
}));

const { persistPageShots, deletePageShots, readPageShot, storedViewports, PAGE_SHOTS_BUCKET } =
  await import("../pageShots");

const USER = "9f1e3e8e-0000-4000-8000-000000000001";
const page = (viewport) => ({
  image: new Uint8Array([1, 2, 3]),
  width: viewport === "desktop" ? 1024 : 640,
  height: 8000,
  sectionHeight: viewport === "desktop" ? 640 : 1344,
  truncated: false,
});

let uploaded;
let removed;
let uploadError;
let downloadError;

const storage = () => ({
  supabase: {
    storage: {
      from: (bucket) => ({
        upload: async (path, body, opts) => {
          uploaded.push({ bucket, path, body, opts });
          return { error: uploadError };
        },
        remove: async (paths) => {
          removed.push({ bucket, paths });
          return { error: null };
        },
        download: async (path) =>
          downloadError
            ? { data: null, error: { message: "gone" } }
            : { data: { arrayBuffer: async () => new Uint8Array([9, 9]).buffer }, error: null, path },
      }),
    },
  },
  userId: USER,
});

const bothViewports = { mobile: { screenshot_url: "https://cap/m.png" }, desktop: { screenshot_url: "https://cap/d.png" } };

beforeEach(() => {
  uploaded = [];
  removed = [];
  uploadError = null;
  downloadError = false;
  renderFullPage.mockReset();
  renderFullPage.mockImplementation(async (_url, viewport) => page(viewport));
});

describe("keeping the pictures the read was written from", () => {
  it("stores both viewports with the geometry every later crop is arithmetic on", async () => {
    const paths = await persistPageShots(bothViewports, storage());
    expect(Object.keys(paths).sort()).toEqual(["desktop", "mobile"]);
    expect(paths.mobile.section_height).toBe(1344);
    expect(paths.desktop.width).toBe(1024);
    expect(paths.mobile.height).toBe(8000);
  });

  /**
   * ⚠️ THE FIRST PATH SEGMENT IS THE WHOLE SECURITY MODEL. The bucket's RLS checks
   * (storage.foldername(name))[1] against auth.uid(), so a path that does not start with the
   * owner's id is not merely untidy — it is a write into someone else's namespace.
   */
  it("puts every file under the owner's own folder", async () => {
    await persistPageShots(bothViewports, storage());
    expect(uploaded).toHaveLength(2);
    for (const u of uploaded) {
      expect(u.bucket).toBe(PAGE_SHOTS_BUCKET);
      expect(u.path.split("/")[0]).toBe(USER);
    }
  });

  /** Two audits of the same page are two records, so they cannot share a file. */
  it("gives each run its own folder rather than overwriting the last one", async () => {
    const a = await persistPageShots(bothViewports, storage());
    const b = await persistPageShots(bothViewports, storage());
    expect(a.mobile.path).not.toBe(b.mobile.path);
    // upsert:false, so a collision would surface as an error rather than silently replacing the
    // picture an older, still-live report is written from.
    expect(uploaded[0].opts.upsert).toBe(false);
  });

  it("keeps the viewport that worked when the other one did not render", async () => {
    renderFullPage.mockImplementation(async (_u, v) => (v === "desktop" ? null : page(v)));
    const paths = await persistPageShots(bothViewports, storage());
    expect(paths.mobile).toBeTruthy();
    expect(paths.desktop).toBeUndefined();
  });

  /**
   * ⚠️ NULL, NOT {}. An empty object reads as "there are shots" at every call site that checks for
   * presence, and each one would then fetch a picture that does not exist.
   */
  it("comes back null rather than empty when nothing could be stored", async () => {
    renderFullPage.mockImplementation(async () => null);
    expect(await persistPageShots(bothViewports, storage())).toBe(null);
  });

  it("comes back null when the upload itself is rejected", async () => {
    uploadError = { message: "bucket missing" };
    expect(await persistPageShots(bothViewports, storage())).toBe(null);
  });

  /** Losing a page read over a screenshot would be the wrong trade in every case. */
  it("never throws, whatever the renderer does", async () => {
    renderFullPage.mockImplementation(async () => { throw new Error("sharp exploded"); });
    await expect(persistPageShots(bothViewports, storage())).resolves.toBe(null);
  });

  it("does nothing at all when there is nowhere to put them", async () => {
    expect(await persistPageShots(bothViewports, { supabase: null, userId: USER })).toBe(null);
    expect(uploaded).toHaveLength(0);
  });
});

describe("removing an audit removes its pictures", () => {
  const shots = (n) => ({
    mobile: { path: `${USER}/run${n}/mobile.jpg` },
    desktop: { path: `${USER}/run${n}/desktop.jpg` },
  });

  it("sweeps every viewport of every row in one call", async () => {
    const s = storage();
    await deletePageShots([shots(1), shots(2)], { supabase: s.supabase });
    expect(removed).toHaveLength(1);
    expect(removed[0].paths).toHaveLength(4);
    expect(removed[0].bucket).toBe(PAGE_SHOTS_BUCKET);
  });

  /** A prune batch mixes rows written before the bucket existed with rows written after. */
  it("skips rows that never had pictures without failing the batch", async () => {
    const s = storage();
    await deletePageShots([null, shots(1), { mobile: null }], { supabase: s.supabase });
    expect(removed[0].paths).toEqual([`${USER}/run1/mobile.jpg`, `${USER}/run1/desktop.jpg`]);
  });

  it("makes no request when there is nothing to remove", async () => {
    const s = storage();
    await deletePageShots([null, {}], { supabase: s.supabase });
    expect(removed).toHaveLength(0);
  });
});

describe("reading one back", () => {
  it("hands over the bytes with the geometry stored beside them", async () => {
    const s = storage();
    const shot = await readPageShot(
      { mobile: { path: `${USER}/r/mobile.jpg`, width: 640, height: 8000, section_height: 1344, truncated: true } },
      "mobile",
      { supabase: s.supabase },
    );
    expect(shot.bytes.length).toBe(2);
    expect(shot.sectionHeight).toBe(1344);
    expect(shot.truncated).toBe(true);
  });

  /** A blob can be gone while its row survives — a prune that removed files then failed on rows. */
  it("returns null rather than throwing when the file is gone", async () => {
    downloadError = true;
    const s = storage();
    expect(await readPageShot({ mobile: { path: "x" } }, "mobile", { supabase: s.supabase })).toBe(null);
  });

  it("returns null for a viewport this audit never captured", async () => {
    const s = storage();
    expect(await readPageShot({ mobile: { path: "x" } }, "desktop", { supabase: s.supabase })).toBe(null);
  });

  /** The viewer's toggle offers only devices that will actually load. */
  it("names the viewports an audit really has", () => {
    expect(storedViewports({ mobile: { path: "a" }, desktop: null })).toEqual(["mobile"]);
    expect(storedViewports({ mobile: { path: "a" }, desktop: { path: "b" } })).toEqual(["mobile", "desktop"]);
    expect(storedViewports(null)).toEqual([]);
  });
});
