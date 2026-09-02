"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { SelectPopover, SkeletonBar } from "@/components/ui";
import { useProducts } from "@/hooks/products/useProducts";
import { productChoices } from "@/components/features/ads/ProductChoiceModal/productChoices";
import AddProductModal from "@/components/features/home/HomeAssetsPanel/AddProductModal/AddProductModal";
import CompetitorInput from "./CompetitorInput";
import KeywordInput from "./KeywordInput";

/**
 * What to research. One required question and one optional one.
 *
 * ⚠️ THE PRODUCT IS REQUIRED, AND "EVERYTHING I SELL" IS GONE. It read like the
 * safe default and it was the worst answer available: the search terms are built
 * from what the run is about, so a whole catalogue produces terms broad enough to
 * find rivals in four different categories at once and a report that is a survey
 * of nobody's competitors. A run costs real money and takes minutes — spending
 * that on "everything" is spending it on nothing. Naming one product is also what
 * will make a December run comparable to an October one.
 *
 * ⚠️ AN OWNER WITH NO PRODUCTS IS NOT AN OWNER TO TURN AWAY. Requiring the field
 * would otherwise dead-end anyone whose catalogue has not been imported yet, on
 * the screen they came to for research. The list carries the way out: add a
 * product without leaving the form and it is selected when they land back — the
 * same flow the landing-page form already uses.
 *
 * ⚠️ KEYWORD OR COMPETITOR, NEVER BOTH, AND THE TOGGLE EXISTS TO MAKE THAT
 * VISIBLE RATHER THAN SILENT. They were two optional fields side by side, which
 * invited filling in both — and the engine does not treat them as equals: naming
 * a competitor skips the keyword search outright, so every phrase the owner typed
 * was quietly discarded on a run they paid for. A choice the code was already
 * making belongs on screen where it can be argued with.
 *
 * ⚠️ THE KEYWORD SIDE STAYS OPTIONAL WITHIN ITS OWN MODE, and that is the
 * difference between the two. Picking the phrase is the expertise Blot is FOR —
 * an owner who does not have it leaves the box empty and Blot chooses. Naming a
 * competitor has no such fallback: "search by competitor" with no competitor is
 * not a request.
 *
 * ⚠️ IT NAMES THE BUSINESS IN THE BUTTON. Our owner is deciding whether Blot can
 * think, and a generic "Start research" tells them nothing; a button that already
 * knows their business proves Blot read it before they asked.
 */
export default function ResearchForm({ businessName, onRun, running, error }) {
  const { products, isLoading, refetch } = useProducts();
  const [productId, setProductId] = useState(null);
  const [competitors, setCompetitors] = useState([]);
  const [keywords, setKeywords] = useState([]);
  const [mode, setMode] = useState("keyword");
  const [addingProduct, setAddingProduct] = useState(false);

  const byCompetitor = mode === "competitor";

  /**
   * ⚠️ SWITCHING CLEARS THE SIDE BEING LEFT. Keeping it would put the form back
   * in the state the toggle was added to remove — three phrases still in state,
   * invisible, riding along on a run that will ignore them. What is on screen is
   * what runs.
   */
  const pickMode = (next) => {
    if (next === mode) return;
    setMode(next);
    if (next === "competitor") setKeywords([]);
    else setCompetitors([]);
  };

  // productChoices keys on dbId — the Supabase uuid. `products.id` is Shopify's,
  // and posting one resolves to no product at all, silently unscoping the run.
  const productOptions = productChoices(products.filter((p) => p.dbId));
  const hasProducts = productOptions.length > 0;

  const product = productOptions.find((o) => o.key === productId);
  /**
   * ⚠️ WHAT THE LINE UNDER THE BUTTON PROMISES HAS TO BE WHAT ACTUALLY RUNS.
   * Named competitors replace the search outright; the owner's own keywords
   * replace the terms Blot would have picked. Saying "your product" while the
   * run searches three phrases they typed would be the caption lying about a
   * paid job.
   */
  const subject = byCompetitor
    ? competitors.map((c) => c.page_name).join(", ")
    : keywords.length
      ? keywords.join(", ")
      : product?.label;

  // Competitor mode has nothing to run without a name; keyword mode falls back
  // to Blot picking the terms, which is the normal path.
  const ready = !!productId && (!byCompetitor || competitors.length > 0);

  return (
    <>
      <div className="flex h-full min-h-0 items-center justify-center overflow-y-auto px-4 py-10">
        <div className="w-full max-w-sm space-y-6">
          <header>
            <h3 className="text-[17px] font-semibold tracking-tight text-ink">
              Ask Blot for competitor research
            </h3>
          </header>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-ink">
                Which product should Blot research?
              </span>
              {/* The catalogue is one fetch away and this is the required answer,
                  so a bar in its place beats an empty control that looks like the
                  owner has nothing to sell. */}
              {isLoading && !hasProducts ? (
                <SkeletonBar className="h-[38px] w-full rounded-md" />
              ) : (
                <SelectPopover
                  value={productId}
                  onChange={setProductId}
                  options={productOptions}
                  ariaLabel="Product to research"
                  footer={
                    <button
                      type="button"
                      onClick={() => setAddingProduct(true)}
                      className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[13px] font-medium text-plum transition-colors hover:bg-plum/5"
                    >
                      <PlusIcon className="h-4 w-4" />
                      Add a product
                    </button>
                  }
                />
              )}
            </label>

            <div className="space-y-1.5">
              <span className="block text-[12.5px] font-medium text-ink">How should Blot find them?</span>
              {/* ⚠️ KEYWORD IS THE DEFAULT SIDE because it is the one that works
                  with nothing typed in it. An owner who already knows who they
                  are up against will go and say so; one who does not would hit a
                  required field on a screen they came to for answers. */}
              <div className="flex items-center gap-1" role="group" aria-label="How to search">
                {[["keyword", "By keyword"], ["competitor", "By competitor"]].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pickMode(key)}
                    aria-pressed={mode === key}
                    disabled={running}
                    className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50 ${
                      mode === key ? "bg-ink text-paper" : "text-slate hover:bg-slate/10 hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {byCompetitor ? (
              <div className="space-y-1.5">
                <span className="block text-[12.5px] font-medium text-ink">Which competitors?</span>
                <CompetitorInput picked={competitors} onChange={setCompetitors} disabled={running} />
              </div>
            ) : (
              <div className="space-y-1.5">
                <span className="block text-[12.5px] font-medium text-ink">
                  Keywords you want searched{" "}
                  <span className="font-normal text-slate">(optional)</span>
                </span>
                <KeywordInput picked={keywords} onChange={setKeywords} disabled={running} />
              </div>
            )}
          </div>

          {error && <p className="text-[12.5px] leading-relaxed text-apricot">{error}</p>}

          <button
            type="button"
            // Only the chosen side is sent. The engine treats a named competitor
            // as replacing the keyword search, so sending both would re-create
            // the silent discard this toggle exists to end.
            onClick={() => onRun({
              productId,
              competitors: byCompetitor ? competitors : [],
              keywords: byCompetitor ? [] : keywords,
            })}
            disabled={running || !ready}
            className="w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {running ? "Researching…" : `Research competitors${businessName ? ` for ${businessName}` : ""}`}
          </button>

          {/* ⚠️ THE LINE UNDER THE BUTTON SAYS WHY IT IS OFF, NOT JUST THAT IT IS.
              A disabled button with a neutral caption beside it is the version of
              this screen where someone clicks twice and leaves. */}
          <p className="text-center text-[11.5px] text-slate">
            {!productId
              ? hasProducts
                ? "Pick a product to research."
                : "Add a product first, so Blot knows what to look for."
              : ready
                ? `Blot will look at ${subject}. Two or three minutes.`
                : "Name at least one competitor, or search by keyword instead."}
          </p>
        </div>
      </div>

      {/* Adding a product without leaving the form: the catalogue refreshes and
          the new one is selected, so they land back here with the answer filled
          in. Same flow as the landing-page form. */}
      <AddProductModal
        isOpen={addingProduct}
        onClose={() => setAddingProduct(false)}
        onCreated={async (created) => {
          setAddingProduct(false);
          await refetch();
          // The id from the create response, not a lookup in the pre-refetch list.
          if (created?.dbId) setProductId(created.dbId);
        }}
      />
    </>
  );
}
