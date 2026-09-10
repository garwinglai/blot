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
  const picker = read("AdLibraryToolbar.jsx");

  /**
   * ⚠️ IT IS THE DEFAULT STATE OF THE TAB, NOT A THING THAT APPEARS ONCE THERE
   * ARE RESULTS. The strip it replaced rendered only when a search existed,
   * which is exactly backwards for a control whose job is to start one.
   */
  it("renders the box whether or not a search has run", () => {
    const mount = tab.slice(tab.indexOf("<AdLibraryToolbar") - 400, tab.indexOf("<AdLibraryToolbar"));
    expect(mount, "the box must not be gated on searchTerm").not.toMatch(/\{searchTerm && \($/m);
    expect(tab).toContain("<AdLibraryToolbar");
  });

  /**
   * ⚠️ THE BOX IS THE HONEST VERSION OF THE INDUSTRY DROPDOWN IT REPLACED. A
   * dropdown implied Meta classified these ads — it has no industry facet — and
   * searched the industry's multi-word NAME, which Meta then has to match every
   * word of. A box holding "saas" shows the phrase by being it.
   */
  it("is a text box, pre-filled from what the owner sells", () => {
    expect(picker).toContain("<input");
    expect(picker).not.toContain("INDUSTRY_SEARCH_OPTIONS");
    expect(tab).toContain("const defaultTerm = defaultSearchTerm(business?.industry);");
    // `|| cur`, not a plain set: the brand kit arrives from SWR and can land
    // after the owner has typed, and a straight assignment overwrites them.
    expect(tab).toContain("setQuery((cur) => cur || defaultTerm)");
  });

  /**
   * ⚠️ ON SUBMIT, NOT AS YOU TYPE. A full Ad Library page is one provider call of
   * about seven seconds; firing on a pause would spend one on "mer", "meri" and
   * "merin" on the way to "merino". The arrival search reads the box through a
   * REF for the same reason — depending on `query` makes every keystroke a state
   * the effect wants to fire on.
   */
  it("never searches a half-typed phrase", () => {
    expect(picker).toContain("<form");
    expect(picker).not.toContain("setTimeout");
    expect(picker).not.toMatch(/onChange=\{[^}]*onSubmit/);
    const effect = tab.slice(tab.indexOf("const queryRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("queryRef.current");
    expect(effect).not.toMatch(/^\s*query,$/m);
  });

  /**
   * ⚠️ THE TYPED PHRASE SURVIVES A REOPEN EVEN THOUGH THE GRID DOES NOT. Opening
   * the panel is a fresh start for results; the phrase is a standing choice, and
   * clearing it would bounce an owner studying an adjacent market back to their
   * own every time, under a box that no longer describes the ads.
   */
  it("keeps the typed phrase out of the open reset", () => {
    const clear = tab.slice(tab.indexOf("const clearDisplay"), tab.indexOf("const clearDisplay") + 400);
    expect(clear).not.toContain("setQuery");
  });

  /**
   * ⚠️ THE AUTO-SEARCH MARKS THE ATTEMPT, NOT THE SUCCESS. A failed search leaves
   * the grid empty and searchTerm null — the exact state the effect fires on — so
   * marking on success retries forever, once per render, at one paid provider
   * call each time.
   */
  it("cannot loop when the arrival search fails", () => {
    const effect = tab.slice(tab.indexOf("const autoRanRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("autoRanRef.current = runKey;");
    // Marked BEFORE the search, not after it and not conditionally on the
    // result. Asserted as an ordering rather than as adjacent lines, because the
    // arrival also lands its place on the workspace trail in between.
    expect(effect.indexOf("autoRanRef.current = runKey;"))
      .toBeLessThan(effect.indexOf("handleSearch(term);"));
  });

  /**
   * ⚠️ THE ARRIVAL SEARCH LANDS ITS PLACE, IT DOES NOT RECORD ONE. The tab
   * searches itself the moment it opens, so recording that would stack a step
   * for merely opening the panel and Back would offer to return the owner to the
   * search already in front of them. See lib/workspace/panelTrail.
   */
  it("does not put a back step on the trail for opening the panel", () => {
    const effect = tab.slice(tab.indexOf("const autoRanRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("landSearchView(");
    expect(effect).not.toContain("recordSearchView(");
  });

  /**
   * ⚠️ A CHAT CARD'S PAYLOAD ARRIVES IN THE SAME COMMIT AS THE OPEN, so searchAds
   * is still stale-empty when the arrival effect runs. Without the panelData
   * check, "View competitor ads" races its own card and can overwrite it.
   */
  it("does not race a chat card that is seeding the same open", () => {
    const effect = tab.slice(tab.indexOf("const autoRanRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("if (panelData?.ads?.length) return;");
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
  it("resets the filter and sort when a new phrase runs", () => {
    const pick = tab.slice(tab.indexOf("const handleSubmitQuery"), tab.indexOf("const handleStatusChange"));
    expect(pick).toContain('setFormat("all")');
    expect(pick).toContain('setMaxDays("any")');
    expect(pick).toContain('setSortBy("relevance")');

    /**
     * ⚠️ AND EXPLICITLY NOT ON EVERY SEARCH. Status and country re-run the SAME
     * search with one parameter changed — resetting there throws away a format
     * filter the owner set seconds ago, silently, on a grid that then looks
     * simply wrong to them.
     */
    // handleSearch alone — the slice stops before the filter effect, or it would
    // swallow handleIndustryChange and pass no matter what.
    const fn = tab.slice(tab.indexOf("const handleSearch"), tab.indexOf("const searchAbortRef"));
    expect(fn).not.toContain('setFormat("all")');
    expect(fn).not.toContain('setMaxDays("any")');
    // The cursor belongs to the WHOLE param set, so it is filed under the media
    // type the search actually ran under — paging it from the wrong key returns
    // a different corpus mid-scroll.
    expect(fn).toContain("{ [media]: data.cursor || null }");
  });

  /**
   * ⚠️ A SEARCH THAT FOUND NOTHING IS NOT AN EMPTY TAB. Inviting a search that
   * just ran and failed reads as the box being broken.
   */
  it("names the keyword back when a search found nothing", () => {
    expect(tab).toMatch(/title=\{searchTerm \? `No ads for/);
  });

  /**
   * ⚠️ ONE PICK IS ONE SEARCH. The keyword box searched on submit because a pause
   * in typing would have spent a provider call on "mer", "meri" and "merin" on
   * the way to "merino". A picker has no keystrokes to debounce and no second
   * step to add — but it must not grow one either.
   */
  /**
   * ⚠️ THE CARDS ARE NO LONGER ONE SHAPE, SO THE WALL CANNOT BE A GRID. A grid row
   * is as tall as its tallest cell, so one 9:16 story ad padded the other three
   * cells in its row with dead space. Columns let each card pack against whatever
   * is above it — and break-inside-avoid is the whole reason a card is not sliced
   * across a column boundary.
   */
  it("lays the wall out in columns that respect each ad's shape", () => {
    const card = read("CompetitorAdCard.jsx");
    expect(tab).toContain("break-inside-avoid");
    expect(tab).toMatch(/columns-1 @min-\[360px\]:columns-2/);
    // A forced square is the thing being removed; measuring is what replaces it.
    expect(card).not.toContain("aspect-square");
    expect(card).toContain("naturalWidth");
  });

  /**
   * ⚠️ MEASURED THROUGH A REF AS WELL AS onLoad. A cached image can be complete
   * before React attaches the handler, and onLoad never fires for it — so
   * scrolling back up a column would leave already-seen cards stuck at the
   * placeholder square.
   */
  it("measures a cached image too, not just a freshly loaded one", () => {
    const card = read("CompetitorAdCard.jsx");
    expect(card).toContain("ref={measure}");
    expect(card).toContain("onLoad={(e) => measure(e.currentTarget)}");
  });

  /**
   * ⚠️ SCROLLING IS THE ONLY WAY TO PAGE NOW, SO IT IS THE ONLY THING SPENDING.
   * Paging is the one request the search cache never serves, so each auto-page is
   * a live provider call. With the Load more button gone there is no cap to hand
   * off to — the scroll nudge is what is left: the reader must have MOVED since
   * the last page, so a sentinel that never leaves the viewport (a filter leaving
   * three cards on screen, an observer re-armed by a re-render) buys one page and
   * then waits for a human instead of paging the whole library.
   */
  it("will not buy a second page without the reader moving", () => {
    expect(tab).toContain("const SCROLL_NUDGE_PX = 24;");
    const effect = tab.slice(tab.indexOf("const scrollRef"), tab.indexOf("// Unified favorite toggle"));
    expect(effect).toContain("Math.abs(top - since) < SCROLL_NUDGE_PX) return;");
    expect(effect).toContain("if (s.loadingMore || s.searching || s.exhausted) return;");
    // Rebuilt when the wall remounts, or a re-search leaves it watching a
    // detached sentinel and preloading silently stops after the first filter change.
    expect(effect).toContain("}, [hasResults, searching]);");
    // And the distance owed resets with the result set, or the first page of a
    // new search is measured against a scroll position on the old wall.
    expect(tab).toContain("lastAutoTopRef.current = null;");
  });

  /**
   * ⚠️ THE FOOTER HOLDS NO CONTROL, AND NOTHING MOVES THE READER. Load more went
   * when the wall started loading itself, and the jump-to-first-new-ad went with
   * it — a page now arrives mid-gesture, so scrolling the reader would be the
   * panel wrestling them for the scrollbar.
   */
  it("has no load button and never steals the scroll", () => {
    expect(tab).not.toContain("setScrollToId");
    expect(tab).not.toContain("scrollIntoView");
    expect(tab).not.toContain("handleLoadMore(false)");
    expect(tab).not.toMatch(/>\s*Load more/);
  });

  /**
   * ⚠️ AN EMPTY PAGE IS NOT THE END OF THE LIBRARY. A page can come back entirely
   * duplicate while more pages exist behind it, so only a missing cursor proves
   * exhaustion — the old copy said "No more ads for that search" on any empty
   * page and stopped a search that had plenty left.
   */
  it("retires the button only when the provider says there is no next page", () => {
    expect(tab).toContain("if (!data.cursor) setExhausted(true);");
    expect(tab).toContain("That's everything Meta has for");
    expect(tab).not.toContain("No more ads for that search");
  });

  /**
   * ⚠️ TWO NUMBERS WHENEVER A FILTER IS ON. One count over a narrowed grid reads
   * as everything the search found, and the next thing the owner does is buy
   * another page looking for ads they already have.
   */
  it("says how many are loaded, and how many of them are showing", () => {
    expect(tab).toContain("visibleAds.length === searchAds.length");
    expect(tab).toContain("`Showing ${visibleAds.length} of ${searchAds.length} loaded`");
  });

  /**
   * ⚠️ THE THREE PARAGRAPHS ABOVE THE WALL ARE GONE AND MUST STAY GONE. They were
   * permanent furniture on every open — the industry-to-keyword explainer, the
   * drag-into-chat tip, and the note about Meta publishing no spend — pushing the
   * thing the tab exists for below a screen of preamble.
   */
  it("puts the ads above the fold, not three paragraphs", () => {
    expect(tab).not.toContain("ResearchTip");
    expect(tab).not.toContain("Meta doesn't share competitors");
    expect(tab).not.toContain("Meta has no industry filter");
  });

  /**
   * ⚠️ TWO MODES BECAUSE THEY ARE TWO DIFFERENT PROVIDER ENDPOINTS, not two ways
   * of phrasing one search. A keyword answers "who advertises on this phrase"; an
   * advertiser answers "what is this brand running". Guessing which an owner
   * meant from what they typed would be wrong often, and wrong in a way that
   * looks like a thin result rather than a misread.
   */
  it("offers keyword and business as separate modes", () => {
    expect(picker).toContain('{ key: "keyword", label: "Search keyword" }');
    expect(picker).toContain('{ key: "business", label: "Search business" }');
    expect(picker).toContain("<BusinessSearch");
    expect(tab).toContain('const [searchMode, setSearchMode] = useState("keyword");');
  });

  /**
   * ⚠️ ENTER IS NOT AN AFFORDANCE, WHICH IS WHY BOTH BOXES CARRY A BUTTON. They
   * have always run on submit, and submit was a keypress nobody was told about —
   * worst on a surface that opens ALREADY filled in, where an owner edits the
   * phrase and then waits for a grid that is never coming.
   *
   * ⚠️ AND THE BUSINESS ONE MUST BE type="button". Both boxes live inside one
   * form, so a bare button defaults to submit and would run the KEYWORD box's
   * stale phrase instead of looking up a brand. SearchButton derives the type
   * from whether it was given a handler.
   */
  it("gives both boxes a Search button that cannot submit the wrong one", () => {
    const btn = read("SearchButton.jsx");
    const biz = read("BusinessSearch.jsx");
    expect(btn).toContain('type={onClick ? "button" : "submit"}');
    // Keyword box: no handler, so it submits the form it sits in.
    expect(picker).toContain("<SearchButton disabled={!term || searching} busy={searching} />");
    // Business box: a handler, so it looks the list up instead.
    expect(biz).toContain("onClick={() => look(value)}");
    // Room for it, or the phrase types underneath the button and disappears.
    expect(picker).toContain("pr-[76px]");
    expect(biz).toContain("pr-[76px]");
  });

  /**
   * ⚠️ THE FORM'S SUBMIT IS GUARDED ON THE MODE. An Enter that escapes
   * BusinessSearch's own handler would otherwise run the keyword box's phrase —
   * a search for something the owner is not even looking at.
   */
  it("never submits the keyword box from business mode", () => {
    expect(picker).toContain('if (mode === "keyword" && term && !searching) onSubmit(term);');
  });

  /**
   * ⚠️ SWITCHING MODE MUST NOT SEARCH. The business box holds a NAME that has not
   * been resolved to a page yet — running on the switch would either search a
   * brand's name as a keyword (the wrong question) or search nothing at all.
   */
  it("does not spend a search just by switching mode", () => {
    const fn = tab.slice(tab.indexOf("const handleModeChange"), tab.indexOf("const handleModeChange") + 200);
    expect(fn).not.toContain("handleSearch");
  });

  /**
   * ⚠️ A TYPED NAME IS NOT AN ADVERTISER. The Ad Library matches names fuzzily and
   * its first result is regularly the wrong company — "Bloom" returns Bloomberg
   * before anything called Bloom — so a name becomes a search only after a human
   * has pointed at a specific page. The follower count is what makes that
   * possible, and the lookup is debounced because it costs a credit and ~6s.
   */
  it("makes the owner point at a page before reading it", () => {
    const biz = read("BusinessSearch.jsx");
    expect(biz).toContain("lookupCompanies");
    expect(biz).toContain("DEBOUNCE_MS");
    expect(biz).toContain("onPick({ page_id: company.page_id, page_name: company.page_name })");
    expect(biz).toContain("followers(c)");
  });

  /**
   * ⚠️ THE SAVED-TO PILL HAS TO NAME THE TAB THE AD LANDS ON. Saving mirrors the
   * creative into the asset library, which the UI calls "My creatives" — a toast
   * saying "assets" sends the owner looking for a surface with that name.
   */
  it("names the tab an ad is saved to", () => {
    expect(tab).toContain('setToast("Saved to My creatives")');
    expect(tab).toContain('setToast("Removed from My creatives")');
    expect(tab).not.toContain("Saved to assets");
  });
});

/**
 * ⚠️ CLICKING A CARD IS THE PANEL'S WHOLE POINT, AND EVERY WAY IT BREAKS IS
 * SILENT. The composer still opens and the thumbnail still appears — the ad just
 * never reaches the model, or the product picker never opens and the owner sends
 * a prompt with a bare "@" in it.
 */
describe("copying a competitor ad into chat", () => {
  const tab = read("AdLibraryTab.jsx");
  const card = read("CompetitorAdCard.jsx");
  const media = read("media.js");
  const input = read("../../../chat/ChatInput/hooks/useChatInput.js");
  const drop = read("../../../chat/ChatInput/hooks/useChatInputDrop.js");

  /**
   * ⚠️ A WALL OF IMAGES GIVES NO CLUE THE IMAGES ARE BUTTONS. Every other
   * paragraph above the grid was removed; this one earns its line because the
   * panel's primary action is otherwise undiscoverable.
   */
  it("tells the owner the ads are clickable", () => {
    // ⚠️ AND NAMES BOTH ACTIONS. Hover offers View and Copy ad, so a line still
    // promising that a click copies would be the wall making a promise it no
    // longer keeps — and "hover" is what makes buttons findable when they are
    // invisible until the pointer arrives.
    expect(tab).toContain("Hover an ad to view it or copy it for your product");
  });

  /**
   * ⚠️ THE "@" MUST BE THE LAST CHARACTER. parseInput finds a trigger only when
   * nothing but the query follows it, so anything after it — even a space —
   * closes the product picker before the owner sees it.
   *
   * ⚠️ AND THE "#token" MUST BE IN THE TEXT. The row's token IS the selection
   * (activeImageIds is derived from the text), so an attached image with no token
   * in the composer reaches the model as nothing at all.
   */
  it("writes an ask that opens the product picker and carries the ad", () => {
    // ⚠️ ONE ASK FOR BOTH SOURCES NOW, in replicate_ad's own vocabulary — see
    // AdTemplatesTab/__tests__/templateCopy.test.js for why the template and
    // competitor wordings converged.
    expect(input).toContain("`Replicate this ad #${name} with my own product and branding, same layout @`");
    expect(input).toContain("handleInputChange(text, text.length)");
    const effect = input.slice(
      input.indexOf("if (!adToCopy?.sourceUrl"),
      input.indexOf("// Auto-focus textarea on mount"),
    );
    // insertMention:false, or the attach drops its own token before this text
    // replaces it and the composer ends up holding it twice.
    expect(effect).toContain("insertMention: false");
  });

  /**
   * ⚠️ THE PROMPT MUST NOT WAIT ON THE NETWORK, WHICH IS WHY THE ATTACH IS SYNC.
   * It used to await two sequential round trips — proxy the image down to the
   * browser, upload the same bytes back — before writing a single character, so
   * the click bought a dead screen. The name is decided locally, the row paints
   * from the url the card is already showing, and the store runs behind it.
   */
  it("writes the prompt without awaiting the network", () => {
    const effect = input.slice(
      input.indexOf("if (!adToCopy?.sourceUrl"),
      input.indexOf("// Auto-focus textarea on mount"),
    );
    expect(effect).not.toContain("await ");
    expect(effect).not.toContain("async");
    expect(drop).toContain("const attachResearchReference = useCallback((ad,");
    // One round trip, server-side: handing over the url beats downloading the
    // image and posting it straight back.
    expect(drop).toContain('body: JSON.stringify({ url: ad.sourceUrl || ad.fetchUrl, name })');
  });

  /**
   * ⚠️ AND SUBMIT WAITS SO THE PERSON DOES NOT. The optimistic row holds a Meta
   * CDN url that is signed and expires in days; a reference is re-fetched
   * whenever the conversation is replayed, so sending one mid-store would break
   * later with nothing on screen to say why.
   */
  it("makes the send wait for the store, not the click", () => {
    expect(input).toContain("pendingReferences.current.size > 0");
    expect(input).toContain("storedUrls.has(img.id)");
    // A store that failed resolves null, and that reference is dropped rather
    // than sent broken.
    expect(input).toContain("filter((img) => !!img.url)");
  });

  /**
   * ⚠️ THE CLICK AND THE DRAG BUILD THE SAME PAYLOAD FROM ONE FUNCTION. Two
   * builders drift, and the symptom is a click that silently attaches nothing
   * while dragging the same card still works.
   */
  it("sends the same payload the drag path already sends", () => {
    expect(media).toContain("export function researchRefPayload");
    expect(media).toContain("return JSON.stringify(researchRefPayload(id, url, name));");
    expect(tab).toContain("setAdToCopy(researchRefPayload(");
    expect(drop).toContain("attachResearchReference(parsed);");
  });

  /**
   * ⚠️ AN AD WITH NO STILL HAS NOTHING TO COPY. Some carry only a video whose
   * poster frame never resolved, and sending one prefills an ask about an image
   * that is not there.
   */
  it("refuses an ad with no still image", () => {
    const fn = tab.slice(tab.indexOf("const handleCopyAd"), tab.indexOf("/** One good ad"));
    expect(fn).toContain("if (!ad?.creative_image_url)");
  });

  /**
   * ⚠️ A BORDER GOING ONE SHADE DARKER IS INVISIBLE NEXT TO A FULL-COLOUR AD, and
   * these two actions are this panel's whole point. The hover has to read as
   * "this does something" and NAME both, or one of them is undiscoverable: a wall
   * of images gives no clue the images are interactive at all.
   *
   * ⚠️ AND NOTHING IN IT MAY MOVE THE CARD'S FOOTPRINT. The wall is a masonry of
   * mixed shapes; a hover that changed layout would reflow the columns under the
   * pointer. A transform and an inset ring cannot.
   */
  it("offers View and Copy ad on hover, without reflowing the wall", () => {
    const start = card.indexOf("pointer-events-none absolute inset-0");
    const overlay = card.slice(start, card.indexOf("{onDelete &&", start));
    expect(overlay).toMatch(/>\s*View\s*</);
    expect(overlay).toMatch(/>\s*Copy ad\s*</);
    // ⚠️ THE CONTAINER STAYS INERT AND THE BUTTONS OPT BACK IN. The gradient
    // covers the whole creative, so an interactive container would swallow the
    // card's own click everywhere except the two buttons.
    expect(overlay).toContain("pointer-events-none");
    expect(overlay.match(/pointer-events-auto/g)).toHaveLength(2);
    // ⚠️ AND NEITHER BUTTON MAY ALSO FIRE THE CARD'S CLICK.
    expect(overlay).toContain("e.stopPropagation(); open();");
    expect(overlay).toContain("e.stopPropagation(); copy();");
    // ⚠️ NO COPY BUTTON WITHOUT A STILL TO SEND. Same reason `draggable` is
    // conditional: a button that can only fail is worse than one action.
    expect(overlay).toContain("{ad.creative_image_url && (");
    expect(card).toContain("group-hover:opacity-100");
    expect(card).toContain("hover:-translate-y-0.5");
  });

  /**
   * ⚠️ THE ARTICLE STOPPED BEING A BUTTON WHEN THE OVERLAY GREW REAL CONTROLS.
   * role="button" wrapping buttons is invalid ARIA — a screen reader offers the
   * card and its own actions as siblings — so the two overlay buttons carry the
   * keyboard path and the article's onClick is a mouse convenience with a real
   * equivalent. focus-within is then the only thing that can ring the card.
   */
  it("hands the keyboard path to the buttons, not the article", () => {
    // The tag itself, not the file — the docblock above it explains the removal
    // and asserting over prose fails on the explanation.
    const article = card.slice(card.indexOf("<article"), card.indexOf("<CreativeMedia"));
    expect(article).not.toContain('role="button"');
    expect(article).not.toContain("tabIndex={0}");
    expect(card).toContain("focus-within:ring-2");
    expect(card).toContain("group-focus-within:opacity-100");
    // ⚠️ AND THE ACCESSIBLE NAME CONTAINS THE VISIBLE ONE, or voice control
    // cannot reach a button whose label does not start with the word on it.
    expect(card).toContain("aria-label={`View ad from ${ad.page_name || \"this brand\"}`}");
    expect(card).toContain("aria-label={`Copy ad from ${ad.page_name || \"this brand\"} for my product`}");
  });

  /**
   * ⚠️ A SECOND CLICK MEANS INSTEAD, NOT AS WELL. The click rewrites the whole
   * prompt, so the ad it replaced would sit in the row as a thumbnail no token
   * points at — unselectable, since the ad is in no library to re-tag from.
   *
   * ⚠️ AND IT DROPS ONLY OTHER COMPETITOR ADS. A library asset in the row belongs
   * to the owner and is not this feature's to bin. The drag path keeps appending,
   * because two dragged ads are two references someone deliberately gathered.
   */
  it("swaps the previous ad out, and leaves the owner's own images alone", () => {
    expect(input).toContain("{ insertMention: false, replace: true }");
    expect(drop).toContain("const base = replace ? prev.filter((i) => !i.isReference) : prev;");
    // The drag path must NOT ask for replacement.
    expect(drop).toContain("attachResearchReference(parsed);");
  });

  /**
   * ⚠️ DELETING THE TOKEN REMOVES THE AD, AND ONLY THE AD. A library asset's
   * thumbnail is a working SET that outlives each message so it can be re-tagged
   * by clicking; a research reference has no such life — it is in no library, so
   * a thumbnail left behind after its token is gone cannot be re-tagged or
   * explained.
   *
   * ⚠️ IN handleChange, NOT AN EFFECT ON `value`. Submit, a conversation switch
   * and the credit-restore baton all clear the text programmatically, and an
   * effect could not tell those from a deletion — it would bin the reference
   * every time a message was sent.
   */
  it("removes the ad when its token is deleted, but not when a send clears the text", () => {
    const fn = input.slice(input.indexOf("const handleChange"), input.indexOf("const handleChange") + 1800);
    expect(fn).toContain("tokenInText(newValue, `#${i.name}`)");
    expect(fn).toContain("!i.isReference");
    // The sweep must not live in an effect keyed on the text.
    expect(input).not.toMatch(/useEffect\(\(\) => \{[^}]*isReference[^}]*\}, \[value\]\)/);
  });

  /**
   * ⚠️ THE FLIGHT IS COSMETIC AND MUST STAY THAT WAY. It exists because the panel
   * is on the right and the composer bottom-left, so the thumbnail appearing down
   * there was a state change with no event attached — motion as evidence, which
   * is the only kind this codebase allows. But it cannot report failure, so
   * nothing about the outcome may depend on it: the attach and the prompt already
   * happened by the time it plays.
   */
  it("flies the ad to the composer without gating anything on it", () => {
    const overlay = read("../../AdFlightOverlay.jsx");
    const fn = tab.slice(tab.indexOf("const handleCopyAd"), tab.indexOf("/**\n   * Read everything one advertiser"));
    // A reader who asked for less motion gets the result without the picture.
    expect(fn).toContain('matchMedia?.("(prefers-reduced-motion: reduce)")');
    // No rect (a card that never laid out) still copies.
    expect(fn).toContain("if (rect && stillMoves)");
    // ⚠️ BOTH ENTRY POINTS MEASURE ON THE CLICK. The card's creative sits in a
    // live masonry over lazily decoding images; the modal's is about to be
    // dismissed by the same handler. A rect read a tick later is wrong either way.
    expect(tab).toContain("onCopy={(rect) => handleCopyAd(ad, rect)}");
    expect(card).toContain("const copy = () => onCopy?.(mediaRef.current?.getBoundingClientRect() || null);");
    expect(fn.indexOf("setFlight")).toBeLessThan(fn.indexOf("setAdToCopy"));
    // Portalled and inert: the panel clips twice over, and the flyer must never
    // eat the click the owner is already making somewhere else.
    expect(overlay).toContain("createPortal");
    expect(overlay).toContain('pointerEvents: "none"');
    // transform + opacity only — animating top/left would lay out every frame
    // over a wall of decoding images.
    expect(overlay).toContain("scale: LANDING_PX / Math.max(from.width, 1)");
    expect(overlay).not.toMatch(/animate=\{\{[^}]*top:/);
    // A broken image must not hang the flight until its animation ends.
    expect(overlay).toContain("onError={onDone}");
  });

  /**
   * ⚠️ THE TARGET IS A DOM ATTRIBUTE READ FROM ANOTHER TREE. The panel and the
   * composer share no ancestor short of the workspace; renaming this degrades to
   * "no flight", which is why the lookup is allowed to fail quietly.
   */
  it("aims at the composer's own anchor", () => {
    const overlay = read("../../AdFlightOverlay.jsx");
    const chatInput = read("../../../chat/ChatInput/ChatInput.jsx");
    expect(overlay).toContain('document.querySelector("[data-composer-anchor]")');
    expect(chatInput).toContain("data-composer-anchor");
    expect(overlay).toContain("if (!el) { onDone(); return; }");
  });

  /**
   * ⚠️ THE INSTRUCTION WAS RIGHT AND SIMPLY INVISIBLE. At 11px slate above a wall
   * of colour it sat below the threshold anyone reads, which made the panel's
   * only affordance hint decorative.
   */
  it("draws the instruction as an instruction", () => {
    const row = tab.slice(tab.indexOf("Hover an ad to view it") - 500, tab.indexOf("Hover an ad to view it"));
    expect(row).toContain("text-ink");
    expect(row).toContain("font-medium");
    expect(row).toContain("CursorArrowRaysIcon");
  });

  /**
   * ⚠️ THE CARD IS THE CREATIVE. Headline, primary text, platform glyphs and a
   * variations count under every thumbnail was four lines of copy on a wall whose
   * job is letting someone SCAN creative. What survived is what a reader acts on.
   */
  it("shows the creative and four controls, not the ad's copy", () => {
    // Field reads, not bare words — the docblock above them names what was cut.
    for (const gone of ["ad_creative_bodies", "ad_creative_link_titles", "PlatformLinks", "ad.variations"]) {
      expect(card, gone + " belongs on Meta, not on the card").not.toContain(gone);
    }
    expect(card).toContain("StatusLine");         // running time
    expect(card).toContain("BookmarkIcon");       // save
    expect(card).toContain("ad.ad_snapshot_url"); // View
    expect(card).toContain("onSearchBrand");      // business name
  });

  /**
   * ⚠️ AN ADVERTISER IS READ BY PAGE ID, NEVER BY NAME. Searching "Rhykin Pet Co"
   * as a keyword returns ads whose TEXT contains those words — their own plus
   * whoever else mentions them — and only the few that matched. Measured: the
   * keyword search found 3 of their ads, their library holds 833. The card hands
   * up the whole ad because the page id is already on it.
   */
  it("reads the advertiser's library by page id, not their name", () => {
    expect(card).toContain("onSearchBrand(ad)");
    const fn = tab.slice(tab.indexOf("const handleSearchBrand"), tab.indexOf("const handleModeChange"));
    expect(fn).toContain("if (!ad?.page_id) return;");
    expect(fn).toContain("page_id: ad.page_id");
    const pick = tab.slice(tab.indexOf("const handlePickBusiness"), tab.indexOf("/** One good ad"));
    expect(pick).toContain("const term = name || \"This advertiser\"");
    expect(pick).toContain("handleSearch(term, filtersRef.current, pageId)");
    // The set has to remember WHICH advertiser it came from, or load more
    // continues it by name and appends a different corpus mid-scroll.
    expect(tab).toContain("searchPageId ? { pageId: searchPageId, country } : { query: searchTerm, country }");
    expect(tab).toContain("const loadMoreApiMedia = searchPageId");
  });

  /**
   * ⚠️ NESTED CONTROLS MUST NOT BUBBLE INTO THE CARD'S CLICK. Saving, searching
   * the brand, or leaving for Meta would otherwise ALSO open the ad, on top of
   * whatever that control just did.
   */
  it("keeps its own controls from firing the card's click", () => {
    expect(card).toContain("e.stopPropagation(); onSearchBrand(ad);");
    expect(card).toContain("onClick={(e) => e.stopPropagation()}");
    expect(card).toContain("e.stopPropagation(); // don't open the ad when (un)saving");
  });
});

/**
 * ⚠️ THE WALL HAD NO WAY TO LOOK AT AN AD. A card click fired the whole copy flow
 * — rewrote the composer, attached the creative, opened the product picker — so
 * the only way to READ one was to commit to remaking it, on the panel whose whole
 * job is judging creative. Everything a reader needs to make that judgement (the
 * headline, the primary text, the CTA, the video) was on Meta, in another tab.
 *
 * ⚠️ EVERY WAY THIS BREAKS IS SILENT. The modal still opens; it just opens empty,
 * on the wrong ad, or copies nothing.
 */
describe("the competitor ad detail modal", () => {
  const tab = read("AdLibraryTab.jsx");
  const card = read("CompetitorAdCard.jsx");
  const modal = read("CompetitorAdModal.jsx");

  it("opens on a card click rather than copying", () => {
    expect(card).toContain("const open = () => onOpen?.();");
    expect(tab).toContain("onOpen={() => setDetailAd(ad)}");
    expect(tab).toContain("<CompetitorAdModal");
    expect(tab).toContain("isOpen={!!detailAd}");
  });

  /**
   * ⚠️ IT HOLDS THE AD, NOT AN ID TO LOOK UP. The grid re-sorts, re-filters and
   * pages underneath it, so resolving an id back to a row on every render is a
   * modal that can empty itself while someone is reading it.
   */
  it("keeps hold of the ad the owner opened", () => {
    expect(tab).toContain("const [detailAd, setDetailAd] = useState(null);");
    expect(tab).not.toMatch(/searchAds\.find\(\(a\) => a\.id === detailAd/);
  });

  /**
   * ⚠️ THE COPY IS THE WHOLE REASON THIS SCREEN EXISTS. The card is the creative
   * and nothing else — deliberately, because a wall is for scanning — so if the
   * modal drops these fields too there is nowhere in the product to read an ad.
   */
  it("carries the copy and the context the card leaves out", () => {
    for (const field of [
      "ad_creative_bodies", "ad_creative_link_titles", "ad_creative_link_descriptions",
    ]) {
      expect(modal, `${field} is why this screen exists`).toContain(field);
    }
    // Meta's own field names, because this owner writes ads in Ads Manager.
    expect(modal).toContain("Primary text");
    expect(modal).toContain("Headline");
    expect(modal).toContain("Description");
    // Where it runs, what it asks for, where it sends people, how hard they push
    // it. None of it is a result — Meta publishes no spend, impressions or CTR.
    expect(modal).toContain("PlatformLinks");
    expect(modal).toContain("ad.cta_text");
    expect(modal).toContain("ad.link_domain");
    expect(modal).toContain("ad.variations");
    expect(modal).toContain("ad.ad_snapshot_url");
  });

  /**
   * ⚠️ A BLANK SPACE UNDER THE CREATIVE READS AS A FAILED LOAD. Some snapshots
   * carry no text at all, and the honest answer names whose gap it is.
   */
  it("says an empty snapshot is Meta's gap", () => {
    expect(modal).toContain("const hasCopy =");
    expect(modal).toContain("Meta publishes no text for this one");
  });

  /**
   * ⚠️ COPYING IS A BUTTON NOW, AND THE ORDER AROUND IT MATTERS. The rect is
   * where the flight starts and the same handler dismisses the element it
   * measures, so it has to be read while the modal is still on screen.
   */
  it("makes copying an explicit click, measured before it closes", () => {
    expect(modal).toContain("Copy this ad");
    // Disabled with a reason beats failing after the click with an error above
    // a wall the owner is no longer looking at.
    expect(modal).toContain("const canCopy = !!ad.creative_image_url;");
    expect(modal).toContain("disabled={!canCopy}");
    expect(modal).toContain("onCopy?.(mediaRef.current?.getBoundingClientRect() || null)");
    // The modal's handler, not the card's one-liner above it.
    const at = tab.indexOf("onCopy={(rect) => {");
    const handler = tab.slice(at, at + 200);
    expect(handler).toContain("const ad = detailAd;");
    expect(handler.indexOf("closeDetail()")).toBeLessThan(handler.indexOf("handleCopyAd(ad, rect)"));
  });

  /**
   * ⚠️ THE SAME PROMISE THE MASONRY WALL MAKES. The old modal put the creative in
   * a fixed half-height box with object-contain, which drew a 9:16 story as a
   * sliver between two grey fields — the exact shape problem the grid was
   * rebuilt to stop making.
   */
  it("shows the creative at its own shape, not letterboxed", () => {
    expect(modal).toContain("max-h-[46vh] w-auto max-w-full");
    expect(modal).not.toContain("h-1/2");
    // A video ad always gets the player, poster or not: fbcdn video urls are
    // flaky, and degrading to a still silently dropped play and fullscreen.
    expect(modal).toContain("ResearchVideo");
  });

  /**
   * ⚠️ ONE SOURCE OF TRUTH FOR SAVED, OR THE MODAL AND THE CARD BEHIND IT
   * DISAGREE. Both read savedIds; the modal's single toggle is the only place
   * that picks a direction.
   */
  it("reads saved state from the same place the card does", () => {
    expect(tab).toContain("saved={!!detailAd && savedIds.has(detailAd.id)}");
    expect(tab).toContain("saving={!!detailAd && savingId === detailAd.id}");
    const at = tab.indexOf("const handleToggleSaveDetail");
    expect(tab.slice(at, at + 300)).toContain(
      "savedIds.has(detailAd.id) ? handleUnsaveByMetaId(detailAd.id) : handleSave(detailAd)",
    );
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
    expect(shell).toContain("if (active && !wasActive.current) {");
    expect(shell).toContain("setOpenKey((k) => k + 1);");
    expect(shell).toContain("<BlotResearchTab openKey={openKey} />");
    expect(shell).toContain("openKey={openKey}");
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
    // ⚠️ openTick MUST NOT BE A DEPENDENCY — a tab switch passes `{ tab }`, so it
    // bumps, and the grid would clear every time the owner changed tab. It is
    // read through a ref instead. openWasReplay is here because a back/forward
    // step restores the grid one commit before this fires.
    expect(reset).toContain("}, [openKey, openWasReplay, clearDisplay]);");
    expect(reset).not.toContain("openTick,");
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
   * while media_type, status and country each move it. Language and platform must
   * never appear here — the docblock names them as things that DON'T work, so
   * this checks for a group key rather than the word.
   */
  it("offers only the filters that change the results", () => {
    const keys = [...defs.matchAll(/^\s{4}key: "(\w+)"/gm)].map((m) => m[1]);
    expect(keys.sort()).toEqual(["country"]);
    expect(keys).not.toContain("languages");
    expect(keys).not.toContain("platform");
  });

  /**
   * ⚠️ STATUS AND MEDIA TYPE LEFT THIS POPOVER, THEY DID NOT LEAVE THE PANEL —
   * and losing either silently is exactly the failure this suite exists for.
   * Status became a toolbar control that still writes the provider parameter;
   * media type became the free Format filter, which is why AD_LIBRARY_DEFAULTS
   * still pins mediaType at "ALL" for the search and the cursor keys.
   */
  it("kept status and media type when it moved them out", () => {
    const toolbar = read("AdLibraryToolbar.jsx");
    expect(toolbar).toContain('key: "ACTIVE"');
    expect(toolbar).toContain('key: "INACTIVE"');
    expect(toolbar).toContain("onStatusChange");
    expect(tab).toContain("const handleStatusChange");
    // The tab writes back through the shell, so the settle-and-re-run effect
    // handles it — calling handleSearch here too would buy two searches per click.
    // Sliced to the handler's OWN dependency array rather than to the next
    // landmark down the file: the trail's replay effect sits between the two and
    // legitimately calls handleSearch, so a loose slice would fail on code that
    // is not this handler.
    const start = tab.indexOf("const handleStatusChange");
    const handler = tab.slice(start, tab.indexOf("}, [onFiltersChange]);", start));
    expect(handler).not.toContain("handleSearch");
    expect(shell).toContain("onFiltersChange={setLibraryFilters}");
    expect(defs).toContain('mediaType: "ALL"');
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
    expect(form).toContain("<ProductModal");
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

  // ⚠️ THE FILL COMES FROM THE SHARED Button NOW, not from a class string here,
  // so this asserts the variant rather than the pixels: the run control takes
  // the default (primary, a solid plum), and the Back control beside it is
  // explicitly `subtle`. See controlStyles.
  it("makes the new-run button solid and the history control quiet", () => {
    const header = tab.slice(tab.indexOf("<header"), tab.indexOf("</header>"));
    expect(header).toContain("New research");
    // No variant on the run button means primary — the one filled control here.
    expect(header).not.toMatch(/variant="[^"]*"[\s\S]{0,200}New research/);
    expect(header).toContain('variant="subtle"');
    const history = read("ResearchHistory.jsx");
    expect(history).not.toContain("bg-ink");
    expect(history).not.toContain("bg-plum");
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
    // The shared Button carries the fill and the size now; what matters here is
    // that a control labelled Add sits inside the field and commits the phrase.
    expect(input).toContain(">\n            Add\n          </Button>");
    expect(input).toContain("onClick={commit}");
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
