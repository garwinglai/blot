"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { SelectPopover, SkeletonBar, Button } from "@/components/ui";
import { useProducts } from "@/hooks/products/useProducts";
import { productChoices } from "@/components/features/ads/ProductChoiceModal/productChoices";
import ProductModal from "@/components/features/home/HomeAssetsPanel/ProductModal/ProductModal";
import CompetitorInput from "./CompetitorInput";
import KeywordInput from "./KeywordInput";

/**
 * What to research. One required question and one optional one.
 *
 * ⚠️ The product is required, with no catch-all option. Search terms are built
 * from what the run is about, so a whole catalogue produces terms too broad to
 * find real competitors, on a run that costs money and takes minutes.
 *
 * An owner with no products can add one from the list without leaving the form,
 * and it is selected when they land back, like the landing-page form.
 *
 * ⚠️ Keyword or competitor, never both. The engine skips the keyword search when
 * a competitor is named, so the toggle makes that choice visible instead of
 * silently discarding typed phrases.
 *
 * The keyword side is optional within its mode, since Blot picks the terms when
 * it is empty. Competitor mode needs at least one name.
 *
 * The button names the business, which shows Blot already read it.
 */
export default function ResearchForm({ businessName, onRun, running, error }) {
  const { products, isLoading, refetch } = useProducts();
  const [productId, setProductId] = useState(null);
  const [competitors, setCompetitors] = useState([]);
  const [keywords, setKeywords] = useState([]);
  const [mode, setMode] = useState("keyword");
  const [addingProduct, setAddingProduct] = useState(false);

  const byCompetitor = mode === "competitor";

  // ⚠️ Switching clears the side being left, so what is on screen is what runs.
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
  // ⚠️ The line under the button must name what actually runs: named competitors
  // replace the search, and typed keywords replace the terms Blot would pick.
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
                <SkeletonBar className="h-9 w-full rounded-md" />
              ) : (
                <SelectPopover
                  value={productId}
                  onChange={setProductId}
                  options={productOptions}
                  ariaLabel="Product to research"
                  footer={
                    <Button
                      variant="subtle"
                      size="md"
                      icon={PlusIcon}
                      fullWidth
                      onClick={() => setAddingProduct(true)}
                      className="justify-start rounded-none px-2.5 text-plum hover:bg-plum/5 hover:text-plum"
                    >
                      Add a product
                    </Button>
                  }
                />
              )}
            </label>

            <div className="space-y-1.5">
              <span className="block text-[12.5px] font-medium text-ink">How should Blot find them?</span>
              {/* Keyword is the default side because it works with nothing typed in it. */}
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

          <Button
            size="md"
            fullWidth
            // Only the chosen side is sent. The engine treats a named competitor
            // as replacing the keyword search, so both would silently drop keywords.
            onClick={() => onRun({
              productId,
              competitors: byCompetitor ? competitors : [],
              keywords: byCompetitor ? [] : keywords,
            })}
            disabled={running || !ready}
          >
            {running ? "Researching…" : `Research competitors${businessName ? ` for ${businessName}` : ""}`}
          </Button>

          {/* The line under the button says why it is off, not just that it is. */}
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
      <ProductModal
        isOpen={addingProduct}
        onClose={() => setAddingProduct(false)}
        onSaved={async (created) => {
          setAddingProduct(false);
          await refetch();
          // The id from the create response, not a lookup in the pre-refetch list.
          if (created?.dbId) setProductId(created.dbId);
        }}
      />
    </>
  );
}
