import { describe, it, expect } from "vitest";

/**
 * Every free-tool module loads, and exports what its callers import.
 *
 * ⚠️ THIS EXISTS BECAUSE THE FREE TOOLS ARE PUBLIC AND UNAUTHENTICATED. A renamed
 * export or a moved file anywhere in this graph is a 500 on a page we are actively
 * driving strangers to from the nav, and the unit tests around it all mock their
 * way past the import layer — they would keep passing while the pages were down.
 *
 * It is deliberately assertion-light. It is not testing behavior; it is testing
 * that the wiring holds, which is the one thing thirty small modules across five
 * directories will eventually get wrong.
 */
describe("free tools modules load", () => {
  it("server modules", async () => {
    const store = await import("@/lib/tools/freeToolStore");
    expect(typeof store.createRun).toBe("function");
    expect(typeof store.hasUsedTool).toBe("function");
    expect(typeof store.claimRun).toBe("function");
    expect(typeof store.publicRun).toBe("function");

    const runner = await import("@/services/tools/runFreeTool");
    expect(typeof runner.runFreeTool).toBe("function");

    const ad = await import("@/services/tools/critiqueAdCreative");
    expect(typeof ad.critiqueAdCreative).toBe("function");

    const campaign = await import("@/services/tools/diagnoseCampaign");
    expect(typeof campaign.diagnoseCampaign).toBe("function");

    const brand = await import("@/services/brand/readBusinessIdentity");
    expect(typeof brand.readBusinessIdentity).toBe("function");
    expect(typeof brand.identityPromptBlock).toBe("function");

    const email = await import("@/services/email/freeTools");
    expect(typeof email.sendToolVerifyEmail).toBe("function");
    expect(typeof email.sendToolReportEmail).toBe("function");
  });

  it("api routes", async () => {
    const start = await import("@/app/api/tools/[tool]/start/route");
    expect(typeof start.POST).toBe("function");
    const run = await import("@/app/api/tools/run/route");
    expect(typeof run.POST).toBe("function");
    const identify = await import("@/app/api/onboarding/identify/route");
    expect(typeof identify.POST).toBe("function");
  });

  it("client components", async () => {
    for (const p of [
      "@/components/features/tools/ToolShell",
      "@/components/features/tools/ToolIntake",
      "@/components/features/tools/ToolsIndex",
      "@/components/features/tools/ToolPageBody",
      "@/components/features/tools/ChoiceGroup",
      "@/components/features/tools/LandingPageForm",
      "@/components/features/tools/AdForm",
      "@/components/features/tools/CampaignForm",
      "@/components/features/tools/ReportView",
      "@/components/features/tools/RunReport",
      "@/components/features/landing/TopNav/FreeToolsDropdown",
    ]) {
      const mod = await import(p);
      expect(typeof mod.default, p).toBe("function");
    }
  });

  it("page routes", async () => {
    for (const p of [
      "@/app/tools/page",
      "@/app/tools/layout",
      "@/app/tools/landing-page/page",
      "@/app/tools/ad/page",
      "@/app/tools/campaign/page",
      "@/app/tools/r/[token]/page",
    ]) {
      const mod = await import(p);
      expect(typeof mod.default, p).toBe("function");
    }
  });
});
