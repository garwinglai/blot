import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) =>
  readFileSync(
    join(process.cwd(), "src/components/features/platform/panels/ResearchPanel", f),
    "utf8",
  );

/**
 * ⚠️ SOURCE-TEXT ASSERTIONS, BECAUSE THIS SUITE HAS NO DOM. What is guarded here
 * is reachability: a screen that can be entered and not left, on the one surface
 * where the way out is what stops an owner paying twice for research they
 * already have. Nothing throws when it breaks — the panel just quietly becomes a
 * one-way door.
 */
describe("the research tab's chrome", () => {
  const tab = read("BlotResearchTab.jsx");

  /**
   * ⚠️ THE HEADER MUST SURVIVE THE FORM. It used to unmount the moment "New
   * research" was clicked, so the screen where an owner is about to SPEND on a
   * run was also the only screen with no list of the runs they had already paid
   * for. The guard may test for runs and for a stream in flight; it must not
   * test for the form.
   */
  it("keeps past research reachable while the form is open", () => {
    const guard = tab.match(/\{(hasRuns[^(]*)\(\n\s*<header/)?.[1] || "";
    expect(guard, "the header must render while composing").not.toContain("showForm");
    expect(guard).toContain("hasRuns");
    expect(guard).toContain("!running");
  });

  /**
   * ⚠️ AND THE FORM NEEDS ITS OWN WAY BACK, because the history list hides itself
   * below two runs. An owner with exactly one run who clicked "New research"
   * would otherwise have to start a run to escape the form.
   */
  it("offers a way back out of the form", () => {
    const header = tab.slice(tab.indexOf("<header"), tab.indexOf("</header>"));
    expect(header).toContain("showForm ? (");
    expect(header).toContain("ArrowLeftIcon");
    // ...but only when something was actually left behind. On a fresh open
    // nothing was, and a Back button with nowhere to go is a dead control.
    expect(header).toContain("canGoBack &&");
    expect(tab).toContain("const canGoBack = !!returnTo");
  });

  /**
   * ⚠️ OPENING THE PANEL IS A FRESH START, NOT A RESUME. It used to fall back to
   * the newest run, so the surface for STARTING research opened on research
   * already done. The panel is kept mounted with its display toggled, so there
   * is no unmount to rely on — the reset has to be explicit.
   */
  it("lands on the form every open, not on the last report", () => {
    expect(tab).not.toContain("runs[0]?.id");
    expect(tab).toContain("const activeId = selectedId;");
    expect(tab).toContain("const showForm = !running && !selectedId;");
    const reset = tab.slice(tab.indexOf("if (!openKey) return;"));
    expect(reset).toContain("setSelectedId(null)");
  });

  /**
   * ⚠️ AND THE HISTORY LIST HAS TO SHOW FROM THE FIRST RUN. It hid below two on
   * the reasoning that a list of one is not a choice — true only while the tab
   * opened on that run anyway. It no longer does, so hiding at one would make an
   * owner's only piece of research unreachable once they closed the panel.
   */
  it("shows past research from the first run, not the second", () => {
    const history = read("ResearchHistory.jsx");
    expect(history).toContain("if (!runs.length) return null;");
    expect(history).not.toContain("runs.length < 2");
  });

  /**
   * ⚠️ TWO CONTROLS READING "NEW" A FEW HUNDRED PIXELS APART IS A COIN FLIP ABOUT
   * WHAT YOU ARE ABOUT TO LOSE. The sidebar's New starts a new CHAT. Found by a
   * test that meant to click this one and started a chat instead.
   */
  it("does not label the new-run button just 'New'", () => {
    expect(tab).toContain("New research");
    expect(tab).not.toMatch(/>\s*New\s*</);
  });
});

/**
 * ⚠️ THE AD LIBRARY TAB SPENDS REAL MONEY PER SEARCH, and every failure guarded
 * here loses a search someone already paid for, silently. Nothing throws: the
 * ads just are not there any more.
 */
describe("the ad library's search box", () => {
  const tab = read("AdLibraryTab.jsx");
  const box = read("AdLibrarySearch.jsx");

  /**
   * ⚠️ IT IS THE DEFAULT STATE OF THE TAB, NOT A THING THAT APPEARS ONCE THERE
   * ARE RESULTS. The strip it replaced rendered only when a search existed,
   * which is exactly backwards for a control whose job is to start one.
   */
  it("renders the box whether or not a search has run", () => {
    const mount = tab.slice(tab.indexOf("<AdLibrarySearch") - 400, tab.indexOf("<AdLibrarySearch"));
    expect(mount, "the box must not be gated on searchTerm").not.toMatch(/\{searchTerm && \($/m);
    expect(tab).toContain("<AdLibrarySearch");
  });

  /**
   * ⚠️ A SEARCH RUN BEFORE THE CHAT EXISTED BELONGS TO THE CHAT THAT APPEARS.
   * The box made this reachable: ads used to arrive only from a chat card, which
   * cannot exist without a conversation. Now an owner can search on a fresh
   * chat, type one message, and the arriving conversation id would run the
   * restore branch and wipe a search they paid for.
   */
  it("adopts a pre-conversation search instead of clearing it", () => {
    expect(tab).toContain("if (prev === null && shownRef.current.ads.length) {");
    // Read through a ref, because depending on the ads would re-run the
    // conversation effect on every appended page.
    expect(tab).toContain("shownRef.current = {");
    const effect = tab.slice(tab.indexOf("const prevConvRef"), tab.indexOf("// Optimistic save"));
    expect(effect).not.toMatch(/\}, \[convId, clearDisplay, setResearch\]\);/);
  });

  /**
   * ⚠️ THE VIEW CONTROLS DESCRIBE THE OLD RESULT SET. A "video only" chip left on
   * from the last keyword silently hides most of the new one, and the sort is an
   * order over ads that are gone.
   */
  it("resets the filter and sort when a new keyword runs", () => {
    const fn = tab.slice(tab.indexOf("const handleSearch"), tab.indexOf("// Optimistic save"));
    expect(fn).toContain('setMediaFilter("all")');
    expect(fn).toContain('setSortBy("relevance")');
    // The cursor belongs to the WHOLE param set, so it is filed under the media
    // type the search actually ran under — paging it from the wrong key returns
    // a different corpus mid-scroll.
    expect(fn).toContain("{ [f.mediaType]: data.cursor || null }");
  });

  /**
   * ⚠️ A SEARCH THAT FOUND NOTHING IS NOT AN EMPTY TAB. Inviting a search that
   * just ran and failed reads as the box being broken.
   */
  it("names the keyword back when a search found nothing", () => {
    expect(tab).toMatch(/title=\{searchTerm \? `No ads for/);
  });

  /**
   * ⚠️ ON SUBMIT, NOT AS YOU TYPE. A full Ad Library page is one provider call
   * and the whole screen; firing on a pause would spend a search on "mer",
   * "meri" and "merin" on the way to "merino".
   */
  it("only searches on submit", () => {
    expect(box).toContain("<form");
    expect(box).not.toContain("setTimeout");
    expect(box).not.toMatch(/onChange=\{[^}]*onSubmit/);
  });
});

/**
 * ⚠️ THE OPEN KEY IS THE ONLY THING THAT MAKES "OPENING IS A FRESH START" TRUE,
 * and every way of getting it wrong is silent: the panel still renders, it just
 * resumes, or it blows away a chat card's ads.
 */
describe("the panel's open key", () => {
  const shell = read("ResearchPanel.jsx");
  const lib = read("AdLibraryTab.jsx");

  /**
   * ⚠️ IT WATCHES activePanel, NOT openTick. Persistent panels are kept mounted
   * with display toggled, so there is no mount to hook — and openTick is wrong
   * twice over: the sidebar opens with no data so it never bumps, while a tab
   * switch passes `{ tab }` so it always does. Exactly backwards.
   */
  it("steps on the panel becoming active", () => {
    expect(shell).toContain('const active = activePanel === "research";');
    expect(shell).toContain("if (active && !wasActive.current) setOpenKey");
    expect(shell).toContain("<BlotResearchTab openKey={openKey} />");
    expect(shell).toContain("<AdLibraryTab openKey={openKey}");
  });

  /**
   * ⚠️ A CHAT CARD MUST STILL WIN, AND DECLARATION ORDER DOES NOT DELIVER THAT.
   * openKey is derived in an effect in the PARENT, so it lands one commit late:
   * the card seeds its ads, then the reset fires and would clear them. "View
   * competitor ads" would open on an empty box.
   */
  it("leaves a chat card's payload alone", () => {
    expect(lib).toContain("seededTickRef.current === openTickRef.current");
    expect(lib).toContain("seededTickRef.current = openTickRef.current;");
    // Consumed on read, or a plain reopen after a card open keeps matching a
    // tick that has not moved and never resets.
    expect(lib).toContain("seededTickRef.current = null;");
  });

  /**
   * ⚠️ IT CLEARS THE DISPLAY, NOT THE DATA. clearSearch wipes the session cache
   * and the persisted set too, so opening the panel would silently destroy
   * research the owner paid for.
   */
  it("resets what is on screen without destroying the stored set", () => {
    const reset = lib.slice(lib.indexOf("if (!openKey) return;"), lib.indexOf("// A chat \"View competitor ads\""));
    expect(reset).toContain("clearDisplay()");
    expect(reset).not.toContain("clearSearch");
    // openTick as a dependency would clear on every tab switch, which bumps it.
    expect(reset).toContain("}, [openKey, clearDisplay]);");
  });
});

/**
 * ⚠️ A FILTER THAT SILENTLY DOES NOTHING IS WORSE THAN NO FILTER, because the
 * owner reads the unchanged grid as the filtered answer. Everything guarded here
 * fails that way — quietly, with a full-looking result set.
 */
describe("the ad library's Meta filters", () => {
  const defs = read("../../../../../lib/ads/research/adLibraryFilters.js");
  const shell = read("ResearchPanel.jsx");
  const tab = read("AdLibraryTab.jsx");
  const service = read("../../../../../services/scrapeCreators/adLibrary.js");

  /**
   * ⚠️ ONLY WHAT THE PROVIDER HONOURS. Probed live 2026-09-01: `languages=es` and
   * `platform=INSTAGRAM` return a byte-identical result set to no filter at all,
   * while media_type, status and country each move it.
   */
  it("offers only the filters that change the results", () => {
    const keys = [...defs.matchAll(/^\s{4}key: "(\w+)"/gm)].map((m) => m[1]);
    // Both are named in the docblock as things that DON'T work, so this checks
    // for a group key rather than the word.
    expect(keys.sort()).toEqual(["country", "mediaType", "status"]);
  });

  /** The provider's own defaults, so an untouched control asks for nothing extra. */
  it("defaults to live US ads of any media type", () => {
    expect(defs).toContain('{ country: "US", mediaType: "ALL", status: "ACTIVE" }');
    // The badge counts DEVIATIONS — counting values would badge "3" permanently.
    expect(defs).toContain("(value[k] ?? d) !== d");
  });

  /** Filters over nothing are not filters. */
  it("renders the control only on the tab it belongs to, beside the close X", () => {
    expect(shell).toContain('{activeTab === "library" && (');
    expect(shell).toContain("<AdLibraryFilters");
    // pr-9 is what holds the gap from the panel's absolute top-3 right-3 close X.
    expect(shell).toContain("pl-1 pr-9");
  });

  /**
   * ⚠️ CHANGING A FILTER RE-RUNS THE SEARCH. Leaving the old grid up under changed
   * controls shows ads that do not match the thing describing them.
   */
  it("re-runs the keyword when a filter changes, but not before there is one", () => {
    expect(tab).toContain("if (!searchTermRef.current) return;");
    expect(tab).toContain("firstFilterPass");
    // Every click in that popover costs a provider call, so a burst settles first.
    expect(tab).toContain("FILTER_SETTLE_MS");
    // And the slower of two in-flight searches must not win.
    expect(tab).toContain("searchAbortRef.current?.abort()");
  });

  /** Paging under the default would drop back to live-only ads mid-grid. */
  it("pages more under the same status the search ran with", () => {
    const more = tab.slice(tab.indexOf("const handleLoadMore"), tab.indexOf("// What the grid actually renders"));
    expect(more).toContain('if (status !== "ACTIVE") qs.set("status", status)');
  });

  /**
   * ⚠️ THE ENDPOINT'S OWN DEFAULT IS ACTIVE, so the param is only ever sent to ask
   * for MORE than that — and a value Meta does not know is a filter that is
   * ignored rather than one that errors.
   */
  it("validates the status against our own list before spending a call", () => {
    expect(service).toContain('export const AD_STATUSES = ["ACTIVE", "INACTIVE", "ALL"];');
    expect(service).toContain("AD_STATUSES.includes(status) ? status : \"ACTIVE\"");
    expect(service).toContain('...(state !== "ACTIVE" && { status: state })');
    const route = read("../../../../../app/api/research/search/route.js");
    expect(route).toContain("AD_STATUSES.includes(rawStatus)");
    expect(route).toContain("MEDIA_TYPES.includes(rawMedia)");
  });
});

/**
 * ⚠️ A RUN COSTS REAL MONEY AND TAKES MINUTES, so what it is ABOUT cannot be left
 * blank. "Everything I sell" read like the safe default and was the worst answer
 * available: terms broad enough to find rivals in four categories at once.
 */
describe("the research form's required product", () => {
  const form = read("ResearchForm.jsx");

  it("has no catch-all option and will not run without a product", () => {
    expect(form).not.toContain("Everything I sell");
    expect(form).not.toContain('{ key: "", label:');
    expect(form).toContain("disabled={running || !ready}");
    expect(form).toContain("const ready = !!productId &&");
  });

  /**
   * ⚠️ REQUIRING IT MUST NOT DEAD-END SOMEONE WHOSE CATALOGUE IS NOT IMPORTED.
   * The way out rides in the list itself, the same flow the landing-page form
   * uses, and the new product is selected when they land back.
   */
  it("lets an owner with no products add one without leaving the form", () => {
    expect(form).toContain("<AddProductModal");
    expect(form).toContain("Add a product");
    expect(form).toContain("await refetch();");
    expect(form).toContain("if (created?.dbId) setProductId(created.dbId);");
  });

  /** A disabled button with a neutral caption beside it is a screen people leave. */
  it("says why the button is off", () => {
    expect(form).toContain("Add a product first, so Blot knows what to look for.");
    expect(form).toContain("Pick a product to research.");
  });
});

/**
 * ⚠️ ONE CONTROL STARTS PAID WORK AND THE OTHER OPENS A LIST, and they sit a
 * click apart. They were the same grey text.
 */
describe("the research header's two controls", () => {
  const tab = read("BlotResearchTab.jsx");

  it("makes the new-run button solid and the history control quiet", () => {
    const header = tab.slice(tab.indexOf("<header"), tab.indexOf("</header>"));
    expect(header).toContain("bg-ink px-2.5 py-1 text-[12px] font-medium text-paper");
    const history = read("ResearchHistory.jsx");
    expect(history).not.toContain("bg-ink");
  });
});

/**
 * ⚠️ THE OWNER'S OWN PHRASES ARE THE ONE INPUT NO MODEL MAY TOUCH, and every way
 * of breaking that is silent: the run still works, it just searches something
 * else and reports the answer to a question nobody asked.
 */
describe("the research form's keywords", () => {
  const form = read("ResearchForm.jsx");
  const input = read("KeywordInput.jsx");
  const engine = read("../../../../../services/onboarding/competitorResearch.js");
  const route = read("../../../../../app/api/research/runs/route.js");

  /** Knowing the right phrase is the job Blot is for, so this is an escape hatch. */
  it("stays optional inside its own mode", () => {
    expect(form).toContain("Keywords you want searched");
    expect(form).toContain("(optional)");
    // Keyword mode is ready with nothing typed; competitor mode is not.
    expect(form).toContain("const ready = !!productId && (!byCompetitor || competitors.length > 0);");
  });

  /**
   * ⚠️ A TAG INPUT THAT ONLY COMMITS ON ENTER LOSES THE PHRASE of anyone who
   * types it and then clicks the run button — they never see it become a pill and
   * the run goes without it.
   */
  it("shows an Add button inside the field once there is something to add", () => {
    expect(input).toContain("{pending && !full && (");
    expect(input).toContain("absolute right-1.5 top-1/2");
    expect(input).toContain(">\n            Add\n          </button>");
    // Enter and a trailing comma still work, for people who never look down.
    expect(input).toContain('if (e.key === "Enter")');
    expect(input).toContain('e.target.value.endsWith(",")');
  });

  /** Each keyword is one paid Ad Library call. */
  it("caps how many can be added, on both sides", () => {
    expect(input).toContain("picked.length >= MAX_KEYWORDS");
    expect(route).toContain("cleanKeywords(body?.keywords)");
  });

  /**
   * ⚠️ VERBATIM, AND ROUND ONE ONLY. Rewriting them would spend the owner's round
   * on a near-synonym of their own words; never widening would leave a run that
   * found nothing reporting nothing because one term was narrow.
   */
  it("searches them verbatim in round one and still widens after", () => {
    expect(engine).toContain("let terms = round === 1 && keywords.length\n        ? keywords\n        : await pickSearchTerms(");
  });

  /** The caption promises what actually runs, or it is lying about a paid job. */
  it("names the keywords in the line under the button", () => {
    expect(form).toContain("keywords.join(\", \")");
  });
});

/**
 * ⚠️ A LIST THAT PUSHES THE FORM DOWN MOVES THE BUTTON AWAY FROM THE POINTER.
 * Six rows of matches shoved the run button most of a screen lower, and on a
 * short panel it left the viewport entirely.
 */
describe("the competitor lookup list", () => {
  const input = read("CompetitorInput.jsx");

  it("floats over the form instead of taking space in it", () => {
    expect(input).toContain("createPortal(");
    expect(input).toContain("), document.body)}");
    expect(input).toContain("useAnchoredPopover");
    expect(input).toContain('className="fixed z-[100]');
  });

  /** Nothing to show until a lookup is running or has answered. */
  it("opens on work, not on focus", () => {
    expect(input).toContain("setOpen(looking || options?.length > 0 || !!error);");
  });
});

/**
 * ⚠️ THE TWO SIDES ARE NOT EQUALS AND NEVER WERE. Naming a competitor makes the
 * engine skip the keyword search outright, so a run with both filled in silently
 * discarded every phrase the owner typed — on a job they paid for. The toggle
 * puts a decision the code was already making on screen.
 */
describe("the research form's either/or", () => {
  const form = read("ResearchForm.jsx");

  it("shows one input at a time, chosen by a toggle", () => {
    expect(form).toContain('const [mode, setMode] = useState("keyword");');
    expect(form).toContain('const byCompetitor = mode === "competitor";');
    expect(form).toContain("{byCompetitor ? (");
    expect(form).toContain('aria-pressed={mode === key}');
  });

  /** Keyword is the default side because it is the one that works empty. */
  it("defaults to the side that needs nothing typed in it", () => {
    expect(form).toContain('useState("keyword")');
  });

  /**
   * ⚠️ SWITCHING CLEARS THE SIDE BEING LEFT, or the form is back in the state the
   * toggle removed: phrases still in state, invisible, riding along on a run that
   * will ignore them.
   */
  it("clears the side it leaves, so what is on screen is what runs", () => {
    expect(form).toContain('if (next === "competitor") setKeywords([]);');
    expect(form).toContain("else setCompetitors([]);");
  });

  /** And the submit sends only the chosen side, belt and braces. */
  it("sends only the chosen side", () => {
    expect(form).toContain("competitors: byCompetitor ? competitors : [],");
    expect(form).toContain("keywords: byCompetitor ? [] : keywords,");
  });

  /** A disabled button has to say what would turn it on. */
  it("says what competitor mode is waiting for", () => {
    expect(form).toContain("Name at least one competitor, or search by keyword instead.");
  });
});
