import { describe, it, expect, vi, afterEach } from "vitest";
import { isOpenedTaskChat, isTaskChatPending, markTaskChatReady, noteTaskChatOpened } from "../taskChats";

afterEach(() => vi.unstubAllGlobals());

/**
 * A task's chat opens before the server has made it. Until the server answers,
 * the chat shows a loading row instead of the card, so nothing is sent early.
 */
describe("a task chat opened before it exists", () => {
  it("waits until the server answers, then stays known for the session", () => {
    const fired = [];
    vi.stubGlobal("window", { dispatchEvent: (e) => fired.push(e.detail.conversationId) });
    noteTaskChatOpened("c1");
    expect(isTaskChatPending("c1")).toBe(true);
    markTaskChatReady("c1");
    expect(isTaskChatPending("c1")).toBe(false);
    // Still known, so a late "missing" answer is fetched again rather than treated as a bad link.
    expect(isOpenedTaskChat("c1")).toBe(true);
    expect(fired).toEqual(["c1"]);
  });

  it("never waits on a chat it did not open", () => {
    expect(isTaskChatPending("other")).toBe(false);
    expect(isTaskChatPending(null)).toBe(false);
  });
});

describe("the chat box waits with the chat", () => {
  it("is disabled and says why until the chat exists", async () => {
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const panel = readFileSync(join(process.cwd(), "src/components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx"), "utf8");
    expect(panel).toContain("const preparing = useTaskChatPreparing(o.currentId);");
    expect(panel).toContain("disabled={preparing}");
    expect(panel).toContain("placeholder={preparing ? TUTORIAL_TASK_CHAT.preparing : null}");
  });
});
