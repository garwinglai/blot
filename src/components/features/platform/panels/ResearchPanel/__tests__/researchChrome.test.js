import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) =>
  readFileSync(
    join(process.cwd(), "src/components/features/platform/panels/ResearchPanel", f),
    "utf8",
  );

/**
 * Source-text assertions, because this suite has no DOM. They guard
 * reachability: past research must stay reachable, or an owner pays twice.
 */
describe("the research tab's chrome", () => {
  const tab = read("BlotResearchTab.jsx");

  /**
   * The header renders while the form is open. Its guard may test for runs and a
   * stream in flight, never for the form.
   */
  it("keeps past research reachable while the form is open", () => {
    const guard = tab.match(/\{(hasRuns[^(]*)\(\n\s*<header/)?.[1] || "";
    expect(guard, "the header must render while composing").not.toContain("showForm");
    expect(guard).toContain("hasRuns");
    expect(guard).toContain("!running");
  });

  /** The form has its own way back to the run it was opened from. */
  it("offers a way back out of the form", () => {
    const header = tab.slice(tab.indexOf("<header"), tab.indexOf("</header>"));
    expect(header).toContain("showForm ? (");
    expect(header).toContain("ArrowLeftIcon");
    // Only when something was left behind. On a fresh open there is nowhere to go.
    expect(header).toContain("canGoBack &&");
    expect(tab).toContain("const canGoBack = !!returnTo");
  });

  /**
   * Opening the panel is a fresh start. The panel stays mounted with its display
   * toggled, so the reset has to be explicit.
   */
  it("lands on the form every open, not on the last report", () => {
    expect(tab).not.toContain("runs[0]?.id");
    expect(tab).toContain("const activeId = selectedId;");
    expect(tab).toContain("const showForm = !running && !selectedId;");
    const reset = tab.slice(tab.indexOf("if (!openKey) return;"));
    expect(reset).toContain("setSelectedId(null)");
  });

  /** The history list shows from the first run, or a single run is unreachable. */
  it("shows past research from the first run, not the second", () => {
    const history = read("ResearchHistory.jsx");
    expect(history).toContain("if (!runs.length) return null;");
    expect(history).not.toContain("runs.length < 2");
  });

  /** The sidebar's "New" starts a chat, so this button must say more. */
  it("does not label the new-run button just 'New'", () => {
    expect(tab).toContain("New research");
    expect(tab).not.toMatch(/>\s*New\s*</);
  });
});

/**
 * The Ad Library tab spends real money per search, and every failure guarded
 * here silently loses a search someone already paid for.
 */
describe("the ad library's search box", () => {
  const tab = read("AdLibraryTab.jsx");
  const picker = read("AdLibraryToolbar.jsx");

  /** The box renders before any search, since its job is to start one. */
  it("renders the box whether or not a search has run", () => {
    const mount = tab.slice(tab.indexOf("<AdLibraryToolbar") - 400, tab.indexOf("<AdLibraryToolbar"));
    expect(mount, "the box must not be gated on searchTerm").not.toMatch(/\{searchTerm && \($/m);
    expect(tab).toContain("<AdLibraryToolbar");
  });

  /** A free text box pre-filled with a term, since Meta has no industry facet. */
  it("is a text box, pre-filled from what the owner sells", () => {
    expect(picker).toContain("<input");
    expect(picker).not.toContain("INDUSTRY_SEARCH_OPTIONS");
    expect(tab).toContain("const defaultTerm = defaultSearchTerm(business?.industry);");
    // `|| cur`, not a plain set: the brand kit arrives from SWR and can land
    // after the owner has typed, and a straight assignment overwrites them.
    expect(tab).toContain("setQuery((cur) => cur || defaultTerm)");
  });

  /**
   * Searches on submit, not as you type, since each search is a paid provider
   * call. The arrival search reads the box through a ref for the same reason.
   */
  it("never searches a half-typed phrase", () => {
    expect(picker).toContain("<form");
    expect(picker).not.toContain("setTimeout");
    expect(picker).not.toMatch(/onChange=\{[^}]*onSubmit/);
    const effect = tab.slice(tab.indexOf("const queryRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("queryRef.current");
    expect(effect).not.toMatch(/^\s*query,$/m);
  });

  /** The typed phrase survives a reopen even though the grid does not. */
  it("keeps the typed phrase out of the open reset", () => {
    const clear = tab.slice(tab.indexOf("const clearDisplay"), tab.indexOf("const clearDisplay") + 400);
    expect(clear).not.toContain("setQuery");
  });

  /**
   * The auto-search marks the attempt, not the success. A failed search leaves
   * the state the effect fires on, so marking on success would retry forever.
   */
  it("cannot loop when the arrival search fails", () => {
    const effect = tab.slice(tab.indexOf("const autoRanRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("autoRanRef.current = runKey;");
    // Marked before the search. Asserted as an ordering, because the arrival
    // also lands its place on the workspace trail in between.
    expect(effect.indexOf("autoRanRef.current = runKey;"))
      .toBeLessThan(effect.indexOf("handleSearch(term);"));
  });

  /**
   * The arrival search lands its place rather than recording a Back step for
   * merely opening the panel. See lib/workspace/panelTrail.
   */
  it("does not put a back step on the trail for opening the panel", () => {
    const effect = tab.slice(tab.indexOf("const autoRanRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("landSearchView(");
    expect(effect).not.toContain("recordSearchView(");
  });

  /**
   * A chat card's payload arrives in the same commit as the open, while searchAds
   * is still empty, so the arrival effect checks panelData.
   */
  it("does not race a chat card that is seeding the same open", () => {
    const effect = tab.slice(tab.indexOf("const autoRanRef"), tab.indexOf("// Optimistic save"));
    expect(effect).toContain("if (panelData?.ads?.length) return;");
  });

  /** A search run before the chat existed is adopted by the chat that appears. */
  it("adopts a pre-conversation search instead of clearing it", () => {
    expect(tab).toContain("if (prev === null && shownRef.current.ads.length) {");
    // Read through a ref, because depending on the ads would re-run the
    // conversation effect on every appended page.
    expect(tab).toContain("shownRef.current = {");
    const effect = tab.slice(tab.indexOf("const prevConvRef"), tab.indexOf("// Optimistic save"));
    expect(effect).not.toMatch(/\}, \[convId, clearDisplay, setResearch\]\);/);
  });

  /** The view controls describe the old result set, so a new phrase resets them. */
  it("resets the filter and sort when a new phrase runs", () => {
    const pick = tab.slice(tab.indexOf("const handleSubmitQuery"), tab.indexOf("const handleStatusChange"));
    expect(pick).toContain('setFormat("all")');
    expect(pick).toContain('setMaxDays("any")');
    expect(pick).toContain('setSortBy("relevance")');

    // Not on every search: status and country re-run the same search, and a reset
    // there would discard filters the owner just set. The slice stops before the
    // filter effect so it covers handleSearch alone.
    const fn = tab.slice(tab.indexOf("const handleSearch"), tab.indexOf("const searchAbortRef"));
    expect(fn).not.toContain('setFormat("all")');
    expect(fn).not.toContain('setMaxDays("any")');
    // The cursor is filed under the media type the search ran under.
    expect(fn).toContain("{ [media]: data.cursor || null }");
  });

  /** A search that found nothing names the phrase back, not an empty-tab invite. */
  it("names the keyword back when a search found nothing", () => {
    expect(tab).toMatch(/title=\{searchTerm \? `No ads for/);
  });

  /**
   * Ads come in mixed shapes, so the wall uses columns, not a grid.
   * break-inside-avoid keeps a card from being sliced across columns.
   */
  it("lays the wall out in columns that respect each ad's shape", () => {
    const card = read("CompetitorAdCard.jsx");
    expect(tab).toContain("break-inside-avoid");
    expect(tab).toMatch(/columns-1 @min-\[360px\]:columns-2/);
    // No forced square; the card measures the image instead.
    expect(card).not.toContain("aspect-square");
    expect(card).toContain("naturalWidth");
  });

  /**
   * Measured through a ref as well as onLoad. A cached image can be complete
   * before React attaches the handler, so onLoad never fires for it.
   */
  it("measures a cached image too, not just a freshly loaded one", () => {
    const card = read("CompetitorAdCard.jsx");
    expect(card).toContain("ref={measure}");
    expect(card).toContain("onLoad={(e) => measure(e.currentTarget)}");
  });

  /**
   * Scrolling is the only way to page, and each page is a live provider call. The
   * reader must have moved since the last page, so a sentinel that never leaves
   * the viewport buys one page and then waits for a human.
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

  /** No load button, and nothing scrolls the reader while pages arrive mid-gesture. */
  it("has no load button and never steals the scroll", () => {
    expect(tab).not.toContain("setScrollToId");
    expect(tab).not.toContain("scrollIntoView");
    expect(tab).not.toContain("handleLoadMore(false)");
    expect(tab).not.toMatch(/>\s*Load more/);
  });

  /**
   * Only a missing cursor proves exhaustion. A page can come back entirely
   * duplicate while more pages exist behind it.
   */
  it("retires the button only when the provider says there is no next page", () => {
    expect(tab).toContain("if (!data.cursor) setExhausted(true);");
    expect(tab).toContain("That's everything Meta has for");
    expect(tab).not.toContain("No more ads for that search");
  });

  /** Two numbers whenever a filter is on, so a narrowed count is not read as the total. */
  it("says how many are loaded, and how many of them are showing", () => {
    expect(tab).toContain("visibleAds.length === searchAds.length");
    expect(tab).toContain("`Showing ${visibleAds.length} of ${searchAds.length} loaded`");
  });

  /** No preamble paragraphs above the wall. */
  it("puts the ads above the fold, not three paragraphs", () => {
    expect(tab).not.toContain("ResearchTip");
    expect(tab).not.toContain("Meta doesn't share competitors");
    expect(tab).not.toContain("Meta has no industry filter");
  });

  /** Keyword and business are separate modes on different provider endpoints. */
  it("offers keyword and business as separate modes", () => {
    expect(picker).toContain('{ key: "keyword", label: "Search keyword" }');
    expect(picker).toContain('{ key: "business", label: "Search business" }');
    expect(picker).toContain("<BusinessSearch");
    expect(tab).toContain('const [searchMode, setSearchMode] = useState("keyword");');
  });

  /**
   * Both boxes carry a visible Search button, because Enter alone is not
   * discoverable.
   *
   * The business one must be type="button". Both boxes share one form, so a bare
   * button would submit the keyword box's phrase. SearchButton derives the type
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
   * The form's submit is guarded on the mode, so an Enter escaping BusinessSearch
   * cannot run the keyword box's phrase.
   */
  it("never submits the keyword box from business mode", () => {
    expect(picker).toContain('if (mode === "keyword" && term && !searching) onSubmit(term);');
  });

  /** Switching mode does not search: the business box holds an unresolved name. */
  it("does not spend a search just by switching mode", () => {
    const fn = tab.slice(tab.indexOf("const handleModeChange"), tab.indexOf("const handleModeChange") + 200);
    expect(fn).not.toContain("handleSearch");
  });

  /**
   * A typed name is not an advertiser. The owner picks a specific page (told apart
   * by follower count) before it is read, and the lookup is debounced because it
   * costs a credit and about six seconds.
   */
  it("makes the owner point at a page before reading it", () => {
    const biz = read("BusinessSearch.jsx");
    expect(biz).toContain("lookupCompanies");
    expect(biz).toContain("DEBOUNCE_MS");
    expect(biz).toContain("onPick({ page_id: company.page_id, page_name: company.page_name })");
    expect(biz).toContain("followers(c)");
  });

  /** The save toast names "My creatives", the tab the ad lands on. */
  it("names the tab an ad is saved to", () => {
    expect(tab).toContain('setToast("Saved to My creatives")');
    expect(tab).toContain('setToast("Removed from My creatives")');
    expect(tab).not.toContain("Saved to assets");
  });
});

/**
 * Copying a card is the panel's main action, and every way it breaks is silent:
 * the ad never reaches the model, or the product picker never opens.
 */
describe("copying a competitor ad into chat", () => {
  const tab = read("AdLibraryTab.jsx");
  const card = read("CompetitorAdCard.jsx");
  const media = read("media.js");
  const input = read("../../../chat/ChatInput/hooks/useChatInput.js");
  const drop = read("../../../chat/ChatInput/hooks/useChatInputDrop.js");

  /** The instruction line is the only cue that the ads have actions. */
  it("tells the owner the ads are clickable", () => {
    // It names both hover actions, which are invisible until the pointer arrives.
    expect(tab).toContain("Hover an ad to view it or copy it for your product");
  });

  /**
   * ⚠️ The "@" must be the last character. parseInput finds a trigger only when
   * nothing but the query follows it, so even a trailing space closes the picker.
   *
   * ⚠️ The "#token" must be in the text. The token is the selection
   * (activeImageIds is derived from the text), so an image without one reaches the
   * model as nothing.
   */
  it("writes an ask that opens the product picker and carries the ad", () => {
    // One ask for both sources, in replicate_ad's vocabulary. See
    // AdTemplatesTab/__tests__/templateCopy.test.js.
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
   * The prompt does not wait on the network. The name is decided locally, the row
   * paints from the url the card already shows, and the store runs behind it.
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
   * ⚠️ Submit waits for the store. The optimistic row holds a signed Meta CDN url
   * that expires, and references are re-fetched on replay, so sending mid-store
   * would break later.
   */
  it("makes the send wait for the store, not the click", () => {
    expect(input).toContain("pendingReferences.current.size > 0");
    expect(input).toContain("storedUrls.has(img.id)");
    // A store that failed resolves null, and that reference is dropped rather
    // than sent broken.
    expect(input).toContain("filter((img) => !!img.url)");
  });

  /** Click and drag build the same payload from one function, so they cannot drift. */
  it("sends the same payload the drag path already sends", () => {
    expect(media).toContain("export function researchRefPayload");
    expect(media).toContain("return JSON.stringify(researchRefPayload(id, url, name));");
    expect(tab).toContain("setAdToCopy(researchRefPayload(");
    expect(drop).toContain("attachResearchReference(parsed);");
  });

  /** An ad with no still image has nothing to copy. */
  it("refuses an ad with no still image", () => {
    const fn = tab.slice(tab.indexOf("const handleCopyAd"), tab.indexOf("/** One good ad"));
    expect(fn).toContain("if (!ad?.creative_image_url)");
  });

  /**
   * The hover names both actions, and changes nothing about the card's footprint
   * (a transform and an inset ring), so the masonry never reflows under the pointer.
   */
  it("offers View and Copy ad on hover, without reflowing the wall", () => {
    const start = card.indexOf("pointer-events-none absolute inset-0");
    const overlay = card.slice(start, card.indexOf("{onDelete &&", start));
    expect(overlay).toMatch(/>\s*View\s*</);
    expect(overlay).toMatch(/>\s*Copy ad\s*</);
    // The container stays inert and the buttons opt back in, or the gradient
    // would swallow the card's own click.
    expect(overlay).toContain("pointer-events-none");
    expect(overlay.match(/pointer-events-auto/g)).toHaveLength(2);
    // Neither button may also fire the card's click.
    expect(overlay).toContain("e.stopPropagation(); open();");
    expect(overlay).toContain("e.stopPropagation(); copy();");
    // No copy button without a still to send.
    expect(overlay).toContain("{ad.creative_image_url && (");
    expect(card).toContain("group-hover:opacity-100");
    expect(card).toContain("hover:-translate-y-0.5");
  });

  /**
   * The article is not a button, since role="button" wrapping buttons is invalid
   * ARIA. The overlay buttons carry the keyboard path, and focus-within rings the card.
   */
  it("hands the keyboard path to the buttons, not the article", () => {
    // Slice the tag itself, not the file, so explanatory prose cannot fail it.
    const article = card.slice(card.indexOf("<article"), card.indexOf("<CreativeMedia"));
    expect(article).not.toContain('role="button"');
    expect(article).not.toContain("tabIndex={0}");
    expect(card).toContain("focus-within:ring-2");
    expect(card).toContain("group-focus-within:opacity-100");
    // The accessible name contains the visible one, or voice control cannot
    // reach the button.
    expect(card).toContain("aria-label={`View ad from ${ad.page_name || \"this brand\"}`}");
    expect(card).toContain("aria-label={`Copy ad from ${ad.page_name || \"this brand\"} for my product`}");
  });

  /**
   * A second copy replaces the previous ad, because the click rewrites the whole
   * prompt. It drops only other ads, never the owner's library assets, and the
   * drag path keeps appending.
   */
  it("swaps the previous ad out, and leaves the owner's own images alone", () => {
    expect(input).toContain("{ insertMention: false, replace: true }");
    expect(drop).toContain("const base = replace ? prev.filter((i) => !i.isReference) : prev;");
    // The drag path must NOT ask for replacement.
    expect(drop).toContain("attachResearchReference(parsed);");
  });

  /**
   * Deleting a research ad's token removes it from the row. Library assets stay,
   * since they can be re-tagged.
   *
   * ⚠️ In handleChange, not an effect on `value`. Submit and conversation switches
   * clear the text programmatically, and an effect would read that as a deletion.
   */
  it("removes the ad when its token is deleted, but not when a send clears the text", () => {
    const fn = input.slice(input.indexOf("const handleChange"), input.indexOf("const handleChange") + 1800);
    expect(fn).toContain("tokenInText(newValue, `#${i.name}`)");
    expect(fn).toContain("!i.isReference");
    // The sweep must not live in an effect keyed on the text.
    expect(input).not.toMatch(/useEffect\(\(\) => \{[^}]*isReference[^}]*\}, \[value\]\)/);
  });

  /**
   * The flight is cosmetic and cannot report failure, so nothing about the
   * outcome depends on it.
   */
  it("flies the ad to the composer without gating anything on it", () => {
    const overlay = read("../../AdFlightOverlay.jsx");
    const fn = tab.slice(tab.indexOf("const handleCopyAd"), tab.indexOf("/**\n   * Read everything one advertiser"));
    // A reader who asked for less motion gets the result without the picture.
    expect(fn).toContain('matchMedia?.("(prefers-reduced-motion: reduce)")');
    // No rect (a card that never laid out) still copies.
    expect(fn).toContain("if (rect && stillMoves)");
    // Both entry points measure on the click, since a later rect is wrong.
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
   * The target is a DOM attribute read from another tree. Renaming it degrades to
   * no flight, which is why the lookup may fail quietly.
   */
  it("aims at the composer's own anchor", () => {
    const overlay = read("../../AdFlightOverlay.jsx");
    const chatInput = read("../../../chat/ChatInput/ChatInput.jsx");
    expect(overlay).toContain('document.querySelector("[data-composer-anchor]")');
    expect(chatInput).toContain("data-composer-anchor");
    expect(overlay).toContain("if (!el) { onDone(); return; }");
  });

  /** The instruction is drawn in ink with the cursor glyph, so it is readable over creative. */
  it("draws the instruction as an instruction", () => {
    const row = tab.slice(tab.indexOf("Hover an ad to view it") - 500, tab.indexOf("Hover an ad to view it"));
    expect(row).toContain("text-ink");
    expect(row).toContain("font-medium");
    expect(row).toContain("CursorArrowRaysIcon");
  });

  /** The card is the creative plus four controls. The ad's copy lives in the modal. */
  it("shows the creative and four controls, not the ad's copy", () => {
    // Field reads, not bare words, so prose naming the fields cannot fail it.
    for (const gone of ["ad_creative_bodies", "ad_creative_link_titles", "PlatformLinks", "ad.variations"]) {
      expect(card, gone + " belongs on Meta, not on the card").not.toContain(gone);
    }
    expect(card).toContain("StatusLine");         // running time
    expect(card).toContain("BookmarkIcon");       // save
    expect(card).toContain("ad.ad_snapshot_url"); // View
    expect(card).toContain("onSearchBrand");      // business name
  });

  /**
   * An advertiser is read by page id, never by name. A name searched as a keyword
   * returns only ads whose text contains it. The card hands up the whole ad
   * because the page id is already on it.
   */
  it("reads the advertiser's library by page id, not their name", () => {
    expect(card).toContain("onSearchBrand(ad)");
    const fn = tab.slice(tab.indexOf("const handleSearchBrand"), tab.indexOf("const handleModeChange"));
    expect(fn).toContain("if (!ad?.page_id) return;");
    expect(fn).toContain("page_id: ad.page_id");
    const pick = tab.slice(tab.indexOf("const handlePickBusiness"), tab.indexOf("/** One good ad"));
    expect(pick).toContain("const term = name || \"This advertiser\"");
    expect(pick).toContain("handleSearch(term, filtersRef.current, pageId)");
    // The set remembers which advertiser it came from, or paging continues it by
    // name and appends a different corpus mid-scroll.
    expect(tab).toContain("searchPageId ? { pageId: searchPageId, country } : { query: searchTerm, country }");
    expect(tab).toContain("const loadMoreApiMedia = searchPageId");
  });

  /** Nested controls must not bubble into the card's click and also open the ad. */
  it("keeps its own controls from firing the card's click", () => {
    expect(card).toContain("e.stopPropagation(); onSearchBrand(ad);");
    expect(card).toContain("onClick={(e) => e.stopPropagation()}");
    expect(card).toContain("e.stopPropagation(); // don't open the ad when (un)saving");
  });
});

/**
 * A card click opens a modal to read the ad, and copying is a separate button.
 * Every way this breaks is silent: the modal opens empty, on the wrong ad, or
 * copies nothing.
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

  /** It holds the ad, not an id, so a re-sorting grid cannot empty it mid-read. */
  it("keeps hold of the ad the owner opened", () => {
    expect(tab).toContain("const [detailAd, setDetailAd] = useState(null);");
    expect(tab).not.toMatch(/searchAds\.find\(\(a\) => a\.id === detailAd/);
  });

  /** The modal is the only place to read an ad's copy, since the card shows only the creative. */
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

  /** A snapshot with no text says so, rather than leaving a blank that reads as a failed load. */
  it("says an empty snapshot is Meta's gap", () => {
    expect(modal).toContain("const hasCopy =");
    expect(modal).toContain("Meta publishes no text for this one");
  });

  /**
   * Copying is an explicit button. The rect is read while the modal is still on
   * screen, since the same handler then dismisses it.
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

  /** The modal shows the creative at its own shape, not letterboxed in a fixed box. */
  it("shows the creative at its own shape, not letterboxed", () => {
    expect(modal).toContain("max-h-[46vh] w-auto max-w-full");
    expect(modal).not.toContain("h-1/2");
    // A video ad always gets the player, poster or not: fbcdn video urls are
    // flaky, and a still would drop play and fullscreen.
    expect(modal).toContain("ResearchVideo");
  });

  /** Saved state has one source, savedIds, so the modal and the card cannot disagree. */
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
 * The open key is what makes opening a fresh start. Getting it wrong is silent:
 * the panel resumes, or wipes a chat card's ads.
 */
describe("the panel's open key", () => {
  const shell = read("ResearchPanel.jsx");
  const lib = read("AdLibraryTab.jsx");

  /**
   * It watches activePanel, not openTick. Persistent panels never remount, and
   * openTick bumps on a tab switch but not on a plain sidebar open.
   */
  it("steps on the panel becoming active", () => {
    expect(shell).toContain('const active = activePanel === "research";');
    expect(shell).toContain("if (active && !wasActive.current) {");
    expect(shell).toContain("setOpenKey((k) => k + 1);");
    expect(shell).toContain("<BlotResearchTab openKey={openKey} />");
    expect(shell).toContain("openKey={openKey}");
  });

  /**
   * A chat card's ads survive the open reset. openKey lands a commit after the
   * card seeds its ads, so the reset checks the seeded tick.
   */
  it("leaves a chat card's payload alone", () => {
    expect(lib).toContain("seededTickRef.current === openTickRef.current");
    expect(lib).toContain("seededTickRef.current = openTickRef.current;");
    // Consumed on read, or a plain reopen after a card open keeps matching a
    // tick that has not moved and never resets.
    expect(lib).toContain("seededTickRef.current = null;");
  });

  /** The reset clears the display, never the session cache or persisted set. */
  it("resets what is on screen without destroying the stored set", () => {
    const reset = lib.slice(lib.indexOf("if (!openKey) return;"), lib.indexOf("// A chat \"View competitor ads\""));
    expect(reset).toContain("clearDisplay()");
    expect(reset).not.toContain("clearSearch");
    // openTick must not be a dependency, or every tab switch clears the grid. It is
    // read through a ref. openWasReplay is here because a back/forward step
    // restores the grid one commit before this fires.
    expect(reset).toContain("}, [openKey, openWasReplay, clearDisplay]);");
    expect(reset).not.toContain("openTick,");
  });
});

/**
 * A filter that silently does nothing is worse than no filter, because the owner
 * reads the unchanged grid as the filtered answer.
 */
describe("the ad library's Meta filters", () => {
  const defs = read("../../../../../lib/ads/research/adLibraryFilters.js");
  const shell = read("ResearchPanel.jsx");
  const tab = read("AdLibraryTab.jsx");
  const service = read("../../../../../services/scrapeCreators/adLibrary.js");

  /**
   * Only filters the provider honours. Language and platform change nothing, so
   * they never appear. Checked by group key, since prose may name them.
   */
  it("offers only the filters that change the results", () => {
    const keys = [...defs.matchAll(/^\s{4}key: "(\w+)"/gm)].map((m) => m[1]);
    expect(keys.sort()).toEqual(["country"]);
    expect(keys).not.toContain("languages");
    expect(keys).not.toContain("platform");
  });

  /**
   * Status is a toolbar control that writes the provider parameter, and media
   * type is the free Format filter, so AD_LIBRARY_DEFAULTS pins mediaType at "ALL"
   * for the search and the cursor keys.
   */
  it("kept status and media type when it moved them out", () => {
    const toolbar = read("AdLibraryToolbar.jsx");
    expect(toolbar).toContain('key: "ACTIVE"');
    expect(toolbar).toContain('key: "INACTIVE"');
    expect(toolbar).toContain("onStatusChange");
    expect(tab).toContain("const handleStatusChange");
    // The tab writes back through the shell, so the settle effect runs the search.
    // Searching in the handler too would buy two searches per click. Sliced to the
    // handler's own dependency array, because the replay effect below it
    // legitimately calls handleSearch.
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

  /** Changing a filter re-runs the search, so the grid always matches its controls. */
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
   * The endpoint defaults to ACTIVE, so status is sent only to ask for more. An
   * unknown value would be silently ignored, so it is validated first.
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
 * A run costs real money and takes minutes, so it requires one product. A whole
 * catalogue produces search terms too broad to find real competitors.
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
   * An owner with no products can add one from the list, and it is selected when
   * they land back.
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

/** One header control starts paid work and the other opens a list, so they must look different. */
describe("the research header's two controls", () => {
  const tab = read("BlotResearchTab.jsx");

  // The fill comes from the shared Button, so this asserts the variant: the run
  // control takes the default (primary) and the Back control is `subtle`.
  // See controlStyles.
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
 * The owner's own phrases are searched as typed. Breaking that is silent: the run
 * just searches something else.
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
   * A tag input that only commits on Enter loses the phrase of anyone who types
   * it and then clicks the run button.
   */
  it("shows an Add button inside the field once there is something to add", () => {
    expect(input).toContain("{pending && !full && (");
    expect(input).toContain("absolute right-1.5 top-1/2");
    // A control labelled Add sits inside the field and commits the phrase.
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
   * Verbatim in round one only. Later rounds may still widen, so one narrow term
   * does not leave the run empty.
   */
  it("searches them verbatim in round one and still widens after", () => {
    expect(engine).toContain("let terms = round === 1 && keywords.length\n        ? keywords\n        : await pickSearchTerms(");
  });

  /** The caption promises what actually runs, or it is lying about a paid job. */
  it("names the keywords in the line under the button", () => {
    expect(form).toContain("keywords.join(\", \")");
  });
});

/** The lookup list floats, so matches never push the run button away. */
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
 * Naming a competitor makes the engine skip the keyword search, so the form is
 * either/or and the toggle makes that visible.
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

  /** Switching clears the side being left, so hidden phrases never ride along. */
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
