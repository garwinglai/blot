import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import {
  ALWAYS_OPEN, CHECKLIST, FEATURE, TASK_IDS, activeTask, allTasksDone, canResume, highlightFeatures,
  isGated, newProgress, normalizeProgress, showsChecklist, tasksDone, unlockedFeatures, visitKeyFor,
} from "../tutorialSteps";
import { CHECKLIST_COPY, TUTORIAL_INTRO, TUTORIAL_TASK_COPY, TUTORIAL_STRIP, TUTORIAL_TASKS } from "../tutorialScript";
import { FINALE_CHOICE_ID, taskForChoiceId, tutorialTaskOf } from "../choiceMessage";

const read = (p) => readFileSync(join(process.cwd(), p), "utf8");

/**
 * The welcome tutorial as three tasks (owner's call 2026-10-08): an intro with
 * Connect Meta, a task to pick, and Skip; in the tutorial, make an ad, analyze a
 * campaign, build a campaign, in any order, with chat open throughout.
 */
const T0 = "2026-10-08T10:00:00.000Z";
const fresh = () => newProgress(T0);
const tutorial = (extra = {}) => ({ ...fresh(), mode: "tutorial", ...extra });

describe("an account halfway through the old tutorial", () => {
  it("is moved to skipped, so it gets the checklist and no lock it never saw", () => {
    const p = normalizeProgress({ started_at: T0, done: { site_scan: true }, skipped: {} });
    expect(p.mode).toBe("skipped");
    expect(isGated(p)).toBe(false);
    expect(showsChecklist(p)).toBe(true);
  });

  it("that finished it counts as done, with no checklist", () => {
    const p = normalizeProgress({ started_at: T0, completed_at: T0, done: {} });
    expect(isGated(p)).toBe(false);
    expect(showsChecklist(p)).toBe(false);
  });

  it("keeps a new-shape row as it is", () => {
    expect(normalizeProgress(fresh()).mode).toBeNull();
    expect(normalizeProgress(null)).toBeNull();
  });
});

describe("what is reachable", () => {
  it("at the intro: chat, history, settings and Integrations for Connect Meta, nothing else", () => {
    const open = unlockedFeatures(fresh(), {});
    for (const f of ALWAYS_OPEN) expect(open.has(f), f).toBe(true);
    expect(open.has(FEATURE.CHAT)).toBe(true);
    expect(open.has(FEATURE.INTEGRATIONS)).toBe(true);
    expect(open.has(FEATURE.PRODUCTS)).toBe(false);
    expect(open.has(FEATURE.BRANDKIT)).toBe(false);
  });

  it("opens a task's panels when it starts, and its rewards when it is done", () => {
    const started = tutorial({ tasks_started: { ad: T0 } });
    expect(unlockedFeatures(started, {}).has(FEATURE.PRODUCTS)).toBe(true);
    expect(unlockedFeatures(started, {}).has(FEATURE.ASSETS)).toBe(false);
    const done = unlockedFeatures(started, { adMade: true });
    expect(done.has(FEATURE.ASSETS)).toBe(true);
    expect(done.has(FEATURE.BRANDKIT)).toBe(true);
  });

  it("drops the gate entirely once skipped or finished", () => {
    expect(unlockedFeatures({ ...fresh(), mode: "skipped" }, {})).toBeNull();
    expect(unlockedFeatures(tutorial({ completed_at: T0 }), {})).toBeNull();
  });
});

describe("tasks", () => {
  it("are done on evidence, never on being started", () => {
    expect(tasksDone({})).toEqual({ ad: false, analysis: false, campaign: false });
    expect(allTasksDone({ adMade: true, analysisDone: true })).toBe(false);
    expect(allTasksDone({ adMade: true, analysisDone: true, campaignBuilt: true })).toBe(true);
  });

  it("the one in hand is the latest started that is not finished", () => {
    const p = tutorial({ tasks_started: { ad: "2026-10-08T10:01:00Z", campaign: "2026-10-08T10:05:00Z" } });
    expect(activeTask(p, {})).toBe("campaign");
    expect(activeTask(p, { campaignBuilt: true })).toBe("ad");
    expect(activeTask(p, { campaignBuilt: true, adMade: true })).toBeNull();
  });

  it("glows the task's panels until they have been visited", () => {
    const p = tutorial({ tasks_started: { campaign: T0 } });
    expect([...highlightFeatures(p, {})].sort()).toEqual([FEATURE.CAMPAIGNS, FEATURE.PRODUCTS]);
    expect([...highlightFeatures({ ...p, visited: { products: T0 } }, {})]).toEqual([FEATURE.CAMPAIGNS]);
  });
});

describe("the skip checklist", () => {
  it("ticks each item on evidence", () => {
    const p = { ...fresh(), mode: "skipped", visited: { brandkit: T0, assets: T0 } };
    // An agent set up elsewhere does not tick the page visit, and opening
    // Creatives does not tick "an ad made in chat".
    const done = Object.fromEntries(CHECKLIST.map((i) => [i.id, i.done(p, { hasProducts: true, hasAgent: true })]));
    expect(done).toEqual({ brandkit: true, products: true, campaign: false, analysis: false, auto_agent: false, creatives: false });
  });

  it("counts Settings on the Auto Agent tab as the auto-agent visit", () => {
    expect(visitKeyFor(FEATURE.SETTINGS, { tab: "scheduler" })).toBe("auto_agent");
    expect(visitKeyFor(FEATURE.SETTINGS, { tab: "billing" })).toBeNull();
    expect(visitKeyFor(FEATURE.BRANDKIT, {})).toBe(FEATURE.BRANDKIT);
    expect(CHECKLIST.find((i) => i.id === "auto_agent")).toMatchObject({ panel: FEATURE.SETTINGS, data: { tab: "scheduler" } });
  });

  it("hides itself once every item is done", () => {
    const all = {
      ...fresh(), mode: "skipped", visited: { brandkit: T0, auto_agent: T0 },
    };
    const signals = { hasProducts: true, hasCampaigns: true, analysisDone: true, adMade: true };
    expect(showsChecklist(all, signals)).toBe(false);
    expect(showsChecklist(all, { ...signals, adMade: false })).toBe(true);
  });

  it("hides for good once dismissed", () => {
    expect(showsChecklist({ ...fresh(), mode: "skipped", checklist_dismissed_at: T0 })).toBe(false);
  });
});

describe("the copy", () => {
  it("names every task and checklist item", () => {
    for (const id of TASK_IDS) expect(TUTORIAL_TASK_COPY[id]?.title, id).toBeTruthy();
    for (const item of CHECKLIST) expect(CHECKLIST_COPY.items[item.id]?.title, item.id).toBeTruthy();
  });

  it("keeps the house rules: no em dashes, no semicolons", () => {
    const strings = JSON.stringify([TUTORIAL_INTRO, TUTORIAL_TASK_COPY, CHECKLIST_COPY, TUTORIAL_STRIP.skip]);
    expect(strings).not.toMatch(/[—;]/);
  });
});

describe("the route", () => {
  const route = readFileSync(join(process.cwd(), "src/app/api/tutorial/route.js"), "utf8");

  it("never stores a task as done; it reads the work", () => {
    expect(route).toContain("readTutorialEvidence(supabase, user.id, progress.started_at)");
    expect(route).not.toMatch(/tasks_done/);
  });

  it("lets the tutorial be chosen from the intro or resumed from a skip, and skipped at any time", () => {
    expect(route).toContain('(body.mode === "tutorial" && !t.mode) || resuming || body.mode === "skipped"');
  });
});

describe("the ad task", () => {
  it("glows what a finished ad opened, until each is visited", () => {
    const p = tutorial({ tasks_started: { ad: T0 } });
    const lit = highlightFeatures(p, { adMade: true });
    expect([...lit].sort()).toEqual([FEATURE.ASSETS, FEATURE.BRANDKIT, FEATURE.RESEARCH].sort());
    expect(highlightFeatures({ ...p, visited: { assets: T0, brandkit: T0, research: T0 } }, { adMade: true }).size).toBe(0);
  });

  it("stores readable text for the follow-up, in a full and a short Brand Kit version", async () => {
    const { taskForChoiceId, choiceMessageContent } = await import("../choiceMessage");
    const full = taskForChoiceId("ad_done");
    const soft = taskForChoiceId("ad_done_soft");
    expect(full.isBeat && soft.isBeat).toBe(true);
    expect(choiceMessageContent(full)).toMatch(/Brand Kit/);
    expect(choiceMessageContent(full).length).toBeGreaterThan(choiceMessageContent(soft).length);
    expect(choiceMessageContent(full) + choiceMessageContent(soft)).not.toMatch(/[—;]/);
  });

  it("picks the short version only once the Brand Kit was introduced, and decides before marking it", () => {
    const ctx = readFileSync(join(process.cwd(), "src/contexts/TutorialContext.jsx"), "utf8");
    // The variant is read off `introduced` in the call, and sayBeat marks the
    // topics only after posting, so a first-time intro is never the short one.
    expect(ctx).toContain('sayBeat("ad", progress?.introduced?.brandkit ? "ad_done_soft" : "ad_done"');
    const fn = ctx.slice(ctx.indexOf("const sayBeat"));
    expect(fn.indexOf("sayInThread(id)")).toBeLessThan(fn.indexOf("markIntroduced(key)"));
    // Its own marker, so a reload never posts the follow-up twice.
    expect(fn).toContain("progress?.done?.[`${task}_said`]");
  });

  it("sends the product pick through the chat's own send, with the product's row id", () => {
    const card = readFileSync(join(process.cwd(), "src/components/features/tutorial/TutorialAdTask.jsx"), "utf8");
    const panel = readFileSync(join(process.cwd(), "src/components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx"), "utf8");
    expect(card).toContain("products: [product.dbId]");
    expect(panel).toContain("window.addEventListener(TUTORIAL_SEND_EVENT, onSend)");
  });
});

describe("the analysis task", () => {
  it("can be set aside, and a set-aside task still lets the tutorial end", async () => {
    const { tasksFinished } = await import("../tutorialSteps");
    const p = tutorial({ tasks_skipped: { analysis: T0 } });
    expect(tasksFinished(p, {}).analysis).toBe(true);
    expect(allTasksDone({ adMade: true, campaignBuilt: true }, p)).toBe(true);
    expect(allTasksDone({ adMade: true, campaignBuilt: true }, tutorial())).toBe(false);
  });

  it("points at Integrations while Meta is not connected", () => {
    const p = tutorial({ tasks_started: { analysis: T0 } });
    expect(highlightFeatures(p, {}).has(FEATURE.INTEGRATIONS)).toBe(true);
    expect(highlightFeatures(p, { metaConnected: true }).has(FEATURE.INTEGRATIONS)).toBe(false);
  });

  it("only offers campaigns that ran on Meta, paused ones included", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/tutorial/route.js"), "utf8");
    expect(route).toContain('.not("meta_campaign_id", "is", null)');
    expect(route).toContain('const NEVER_RAN = ["planning", "draft"]');
  });

  it("runs the read itself rather than asking chat, and reads the stream to the end", () => {
    const picker = readFileSync(join(process.cwd(), "src/components/features/tutorial/AnalysisCampaignPicker.jsx"), "utf8");
    expect(picker).toContain("/api/campaigns/${c.metaId}/report");
    expect(picker).toContain("await res.text()");
    // Stored first, so a reload shows the read running instead of offering a second.
    expect(picker.indexOf("recordAnalysisPick(")).toBeLessThan(picker.indexOf("await fetch("));
  });

  it("turns the morning check on only from the owner's click, through the same route as Settings", () => {
    const offer = readFileSync(join(process.cwd(), "src/components/features/tutorial/AutoAgentOffer.jsx"), "utf8");
    expect(offer).toContain('fetch("/api/schedules"');
    expect(offer).toContain("onClick={turnOn}");
  });
});

describe("the campaign task", () => {
  it("gives each topic its full intro the first time and the short one after", async () => {
    const { soft } = await import("@/components/features/tutorial/CampaignBeat");
    const said = "2026-10-08T10:30:00.000Z";
    const p = { done: { campaign_said: said }, introduced: { auto_agent: "2026-10-08T10:10:00.000Z", brandkit: "2026-10-08T10:30:01.000Z" } };
    expect(soft(p, "auto_agent")).toBe(true); // met in the analysis task earlier
    expect(soft(p, "brandkit")).toBe(false); // introduced by this very message
    expect(soft(p, "meta")).toBe(false); // never introduced
  });

  it("is one stored message, readable as history", async () => {
    const { taskForChoiceId, choiceMessageContent } = await import("../choiceMessage");
    const beat = taskForChoiceId("campaign_done");
    expect(beat?.isBeat && beat.campaign).toBe(true);
    expect(choiceMessageContent(beat)).toMatch(/draft is ready/);
  });

  it("asks for nothing up front: the request goes to chat and the campaign flow asks for what it needs", () => {
    const card = readFileSync(join(process.cwd(), "src/components/features/tutorial/TutorialCampaignTask.jsx"), "utf8");
    expect(card).toContain("sendFromTutorial(`Build a campaign for @${product.title}`");
    expect(card).not.toMatch(/margin_percent/);
  });

  it("keeps the house copy rules", async () => {
    const { CAMPAIGN_TASK, CAMPAIGN_BEAT, ANALYSIS_TASK, AUTO_AGENT, AD_TASK } = await import("../tutorialScript");
    const all = JSON.stringify([CAMPAIGN_BEAT, ANALYSIS_TASK, AUTO_AGENT, AD_TASK]) + CAMPAIGN_TASK.intro + CAMPAIGN_TASK.pick;
    expect(all).not.toMatch(/[—;]/);
  });
});

describe("the intro has no Start button", () => {

  it("starts the tutorial from a picked task, in one write", () => {
    const context = read("src/contexts/TutorialContext.jsx");
    // Mode, the task's start and its chat go in one write, built together.
    expect(context).toContain('(body.mode = "tutorial")');
    expect(context).toContain("body.start_task = id;");
    expect(context).toContain("if (Object.keys(body).length) write(body, { ...data, active: true, progress: next });");
    const card = read("src/components/features/tutorial/TutorialIntroCard.jsx");
    expect(card).toContain("onClick={() => pickTask(id)}");
    expect(card).not.toContain('chooseMode("tutorial")');
  });
});

/**
 * Every TUTORIAL_INTRO key a component reads exists. A copy edit once removed a
 * key a button still read, and the intro crashed with "reading 'null'".
 */
describe("the intro copy a component reads", () => {
  it("has every key the tutorial components use", () => {
    const dir = join(process.cwd(), "src/components/features/tutorial");
    const used = new Set();
    for (const file of readdirSync(dir).filter((f) => /\.jsx?$/.test(f))) {
      for (const [, key] of readFileSync(join(dir, file), "utf8").matchAll(/TUTORIAL_INTRO\.(\w+)/g)) used.add(key);
    }
    for (const key of used) expect(TUTORIAL_INTRO[key], key).toBeDefined();
    for (const phase of ["window", "exchange", "done"]) expect(TUTORIAL_INTRO.connecting[phase]).toBeTruthy();
  });
});

/**
 * Each task runs in its own chat. A chat building a campaign reads every later
 * message as the next campaign step, so an ad asked for after the campaign task
 * in a shared thread became campaign questions (2026-10-09).
 */
describe("each task runs in its own chat", () => {
  it("knows which task a choice or its beat belongs to", () => {
    for (const t of TUTORIAL_TASKS.filter((x) => x.tutorialTask)) {
      expect(tutorialTaskOf(taskForChoiceId(t.id))).toBe(t.tutorialTask);
    }
    expect(tutorialTaskOf(taskForChoiceId("ad_done"))).toBe("ad");
    expect(tutorialTaskOf(taskForChoiceId("ad_done_soft"))).toBe("ad");
    expect(tutorialTaskOf(taskForChoiceId("analysis_done"))).toBe("analysis");
    expect(tutorialTaskOf(taskForChoiceId("campaign_done"))).toBe("campaign");
    expect(tutorialTaskOf(taskForChoiceId(FINALE_CHOICE_ID))).toBeNull();
  });

  it("keeps a place for the task chats on every progress", () => {
    expect(newProgress(T0).task_conversations).toEqual({});
    expect(normalizeProgress({ version: 2, task_conversations: { ad: "c1" } }).task_conversations).toEqual({ ad: "c1" });
  });

  it("opens the task's chat at the click, and makes it alongside", () => {
    const context = read("src/contexts/TutorialContext.jsx");
    // The id is made in the browser, recorded by the pick's own write, and opened at once.
    expect(context).toContain("const chatId = existing || crypto.randomUUID();");
    expect(context).toContain("body.task_chat = { task: id, id: chatId };");
    expect(context.indexOf("openChat(chatId);")).toBeGreaterThan(context.indexOf('fetch("/api/tutorial/task-chat"'));
    expect(read("src/app/api/tutorial/route.js")).toContain("t.task_conversations = { ...t.task_conversations, [chat.task]: chat.id };");
    const make = read("src/app/api/tutorial/task-chat/route.js");
    expect(make).toContain("metadata: { tutorial_task: body.task }");
    // A beat follows its task to that chat.
    expect(read("src/app/api/tutorial/choice/route.js")).toContain("gs.tutorial?.task_conversations?.[taskKey]");
  });

  it("does not mistake a task chat it just opened for a bad link", () => {
    const orchestration = read("src/components/features/platform/PersistentChatPanel/useChatOrchestration.js");
    expect(orchestration).toContain("if (isOpenedTaskChat(currentId)) refetchMessages?.();");
  });

  it("only adds a scripted line to the chat it was meant for", () => {
    const panel = read("src/components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx");
    expect(panel).toContain("e.detail.conversationId === currentId");
  });

  it("never steers the owner out of a task's chat", () => {
    const hook = read("src/components/features/tutorial/useTutorialConversation.js");
    expect(hook).toContain("if (currentId && taskConversationIds.includes(currentId)) return;");
  });
});

describe("new chat waits for the tutorial to end (owner's call 2026-10-10)", () => {
  it("is locked at the intro and during the tutorial", () => {
    expect(unlockedFeatures(fresh()).has(FEATURE.NEW_CHAT)).toBe(false);
    expect(unlockedFeatures(tutorial({ tasks_started: { ad: T0 } })).has(FEATURE.NEW_CHAT)).toBe(false);
  });

  it("opens once the tutorial is skipped or finished, while history stays open throughout", () => {
    expect(unlockedFeatures({ ...fresh(), mode: "skipped" })).toBeNull();
    expect(unlockedFeatures(tutorial({ completed_at: T0 }))).toBeNull();
    expect(unlockedFeatures(fresh()).has(FEATURE.HISTORY)).toBe(true);
  });

  it("is checked where a message's own new-chat button lands, not only on the rail", () => {
    const src = read("src/components/features/platform/PersistentChatPanel/useChatOrchestration.js");
    expect(src).toMatch(/isTutorialUnlocked\(FEATURE\.NEW_CHAT\)/);
  });
});

describe("resuming a skipped tutorial", () => {
  const skipped = (extra = {}) => ({ ...fresh(), mode: "skipped", ...extra });

  it("is offered while a task is left", () => {
    expect(canResume(skipped())).toBe(true);
    expect(canResume(skipped(), { adMade: true, analysisDone: true })).toBe(true);
  });

  it("is not offered once every task is done or set aside", () => {
    expect(canResume(skipped(), { adMade: true, analysisDone: true, campaignBuilt: true })).toBe(false);
    expect(canResume(skipped({ tasks_skipped: { analysis: T0 } }), { adMade: true, campaignBuilt: true })).toBe(false);
  });

  it("is never offered to a running, finished or legacy account", () => {
    expect(canResume(tutorial())).toBe(false);
    expect(canResume(fresh())).toBe(false);
    expect(canResume(skipped({ completed_at: T0 }))).toBe(false);
    expect(canResume(normalizeProgress({ started_at: T0, done: {} }))).toBe(false);
  });

  it("is accepted by the route", () => {
    expect(read("src/app/api/tutorial/route.js")).toMatch(/body\.mode === "tutorial" && canResume\(t\)/);
  });
});
