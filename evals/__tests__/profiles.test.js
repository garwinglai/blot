import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateProfile } from "../profiles/_profileSchema";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILES_DIR = path.join(__dirname, "..", "profiles");

function loadProfiles() {
  return fs
    .readdirSync(PROFILES_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({
      file: f,
      data: JSON.parse(fs.readFileSync(path.join(PROFILES_DIR, f), "utf8")),
    }));
}

describe("validateProfile", () => {
  it("rejects non-object input", () => {
    expect(validateProfile(null).valid).toBe(false);
    expect(validateProfile("str").valid).toBe(false);
  });

  it("requires id, label, business, intent", () => {
    expect(validateProfile({}).valid).toBe(false);
    expect(validateProfile({ id: "x" }).valid).toBe(false);
    expect(validateProfile({ id: "x", label: "y" }).valid).toBe(false);
    expect(validateProfile({ id: "x", label: "y", business: { industry: "x" } }).valid).toBe(false);
  });

  it("accepts a complete profile", () => {
    const p = {
      id: "x",
      label: "y",
      business: { industry: "beauty_personal_care" },
      intent: {},
    };
    expect(validateProfile(p).valid).toBe(true);
  });

  it("rejects unknown stage", () => {
    const p = {
      id: "x",
      label: "y",
      business: { industry: "beauty_personal_care" },
      intent: {},
      stage: "unknown_stage",
    };
    expect(validateProfile(p).valid).toBe(false);
  });
});

describe("all profile fixtures", () => {
  const profiles = loadProfiles();

  it("found at least one profile", () => {
    expect(profiles.length).toBeGreaterThan(0);
  });

  for (const { file, data } of profiles) {
    it(`${file} validates`, () => {
      const v = validateProfile(data);
      expect(v.valid, `${file}: ${v.reason}`).toBe(true);
    });

    it(`${file} has unique id matching file name`, () => {
      const expected = file.replace(/\.json$/, "");
      expect(data.id).toBe(expected);
    });

    it(`${file} has a matching expected-shape doc`, () => {
      const mdPath = path.join(
        __dirname,
        "..",
        "expected-shapes",
        `${data.id}.expected.md`,
      );
      expect(fs.existsSync(mdPath), `missing expected-shape doc at ${mdPath}`).toBe(true);
    });
  }
});
