"use client";

import { useEffect, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Input, AnimatedBorder } from "@/components/ui";
import { useProducts } from "@/hooks/products/useProducts";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";
import { productChoices } from "@/components/features/ads/ProductChoiceModal/productChoices";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import AddProductModal from "@/components/features/home/HomeAssetsPanel/AddProductModal/AddProductModal";
import SelectPopover from "./SelectPopover";
import StepRow from "./StepRow";
import { nextPrefill } from "./prefillUrl";

/**
 * Three steps: what you sell, what you want, and the page. Only the last is required.
 *
 * ⚠️ THE PRODUCT IS WHAT TURNS THE MATCH CHECK ON, and it stays optional on purpose. Without it Blot
 * cannot compare the page to anything, and the honest failure is to SAY so — the alternative it used
 * to reach for was reading a price off the page and reporting it back as verified, which proves only
 * that the page agrees with itself.
 *
 * ⚠️ THE OBJECTIVE AND PRODUCT COME FIRST, BEFORE THE URL. They decide what Blot judges the page
 * against, so asking for them after the address made them look like afterthoughts on the thing that
 * mattered. Asked first, in order, they read as the setup for the read rather than extra fields.
 *
 * Only the product ID is posted. The price is read server-side from the record, because the whole
 * value of the check is catching "your record says $34.95, the page says $37.00", and a price the
 * browser sent could be anything.
 */
export default function AnalyzeForm({ onAnalyze, running, error }) {
  const { products, refetch } = useProducts();
  const { landingPrefill, clearLandingPrefill } = useWorkspace();
  const [url, setUrl] = useState("");
  // null = not answered yet (the control shows a dash). "" = answered, and the answer is "none".
  // Keeping those apart is what makes each step's tick mean something the owner actually did.
  const [productId, setProductId] = useState(null);
  const [objective, setObjective] = useState(null);
  const [touched, setTouched] = useState(false);
  /**
   * The last address WE filled in, so switching products can replace it.
   *
   * ⚠️ WITHOUT THIS, THE SECOND PRODUCT NEVER TOOK. The prefill was guarded by "is the box empty",
   * which our own previous prefill fails — so picking a second product left the FIRST one's URL in
   * place and Blot read the wrong page. Held as state rather than a ref because the comparison
   * happens during an event, not a render.
   */
  const [prefilled, setPrefilled] = useState("");
  const [addingProduct, setAddingProduct] = useState(false);

  /**
   * The address chat sent over, when the owner asked Blot to analyze a page and pressed the button
   * under its reply.
   *
   * ⚠️ CONSUMED ONCE AND CLEARED, or it re-fills the box every time they come back to this screen
   * — including after they have analyzed that page, edited the address, and pressed Analyze again.
   * ⚠️ AND IT OVERWRITES WHAT IS THERE, unlike the product prefill below. This one is the owner's
   * own explicit instruction one click ago; deferring to a leftover value from a previous session
   * would ignore the thing they just asked for.
   */
  useEffect(() => {
    if (!landingPrefill) return;
    setUrl(landingPrefill);
    setPrefilled(landingPrefill);
    setTouched(false);
    clearLandingPrefill();
  }, [landingPrefill, clearLandingPrefill]);

  // Validated against the SAME definition the server uses, so a bare domain like "nomohaus.com" is
  // accepted here exactly as it is accepted there.
  const normalized = normalizeWebUrl(url);
  const valid = isWebUrl(normalized);
  const showError = touched && url.trim().length > 0 && !valid;

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || running) return;
    onAnalyze({ url: normalized, productId: productId || null, objective: objective || null });
  };

  /**
   * Picking a product fills in the address it already knows — including when a different product
   * already filled it in. It still never overwrites what the OWNER typed: the page they want read is
   * often not the product's canonical URL, and silently replacing it would analyze the wrong page
   * and look like it worked. See nextPrefill for the distinction that makes both true at once.
   */
  const pickProduct = (id, known = null) => {
    setProductId(id);
    // ⚠️ `known` IS FOR THE JUST-CREATED PRODUCT, AND IT IS NOT OPTIONAL THERE. After AddProductModal
    // saves, `products` in this closure is still the list from before the refetch, so looking the new
    // id up here finds nothing and the URL is silently not prefilled — the one case where prefilling
    // helps most. The caller passes the record it already has instead of racing SWR for it.
    const productUrl = known ?? products.find((p) => p.dbId === id)?.product_url;
    const next = nextPrefill({ url, prefilled, productUrl });
    if (next === null) return;
    setUrl(next);
    setPrefilled(next);
  };

  // ⚠️ `dbId` IS THE ROW ID; `id` IS THE SHOPIFY ID. Sending the Shopify one fails the API's UUID
  // check, which resolves the product to null — and that does not error, it silently turns the match
  // check off. productChoices already keys on dbId; products without one are dropped rather than
  // offered as a choice that cannot work.
  const productOptions = [
    { key: "", label: "Not for a specific product" },
    ...productChoices(products.filter((p) => p.dbId)),
  ];

  // `goodFor` is the objective's own "best for" list, so the description cannot drift from the
  // options the rest of the app offers.
  //
  // ⚠️ "GENERAL REVIEW" IS THE ABSENCE OF AN OBJECTIVE, NOT A SIXTH ONE. It posts no objective, so
  // buildPageAnalysisBrief omits the conversion-action line and judges the page on its own terms —
  // the behaviour was always there, hiding behind a label ("Not sure yet") that read as a gap the
  // owner should come back and fill rather than a legitimate choice. A separate option doing the
  // same thing would be two doors to one room.
  const objectiveOptions = [
    { key: "", label: "General review", description: "No campaign in mind, just read the page" },
    ...OBJECTIVE_OPTIONS.map((o) => ({
      key: o.key,
      label: o.label,
      description: `Best for ${o.goodFor.join(", ").toLowerCase()}`,
    })),
  ];

  return (
    <>
      <form onSubmit={submit}>
        {/* The two setup questions share a row — they are short, related, and both optional, so
            stacking them pushed the address (the only required field) down the screen. */}
        <ol className="grid grid-cols-2 gap-x-4 gap-y-4">
          <StepRow index={1} label="What is this page selling?" complete={productId !== null}>
            <SelectPopover
              value={productId}
              onChange={pickProduct}
              options={productOptions}
              ariaLabel="Which product this page sells"
              footer={
                <button
                  type="button"
                  onClick={() => setAddingProduct(true)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-left text-[13px] font-medium text-plum hover:bg-plum/5 transition-colors"
                >
                  <PlusIcon className="w-4 h-4" />
                  Add a product
                </button>
              }
            />
          </StepRow>

          <StepRow index={2} label="What do you want visitors to do?" complete={objective !== null}>
            <SelectPopover
              value={objective}
              onChange={setObjective}
              options={objectiveOptions}
              ariaLabel="What the campaign is for"
            />
          </StepRow>

          <StepRow index={3} label="Which page should Blot read?" complete={valid} className="col-span-2">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <Input
                  type="text"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onBlur={() => setTouched(true)}
                  placeholder="yourstore.com/products/the-one-you-advertise"
                  aria-label="Landing page address"
                  disabled={running}
                  error={showError ? "That doesn't look like a web address." : undefined}
                />
              </div>
              <button
                type="submit"
                disabled={!valid || running}
                className="relative shrink-0 rounded-md bg-ink text-paper px-4 h-[38px] text-sm font-medium transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {/* Only while it can actually be pressed: a shimmer on a dead button reads as broken. */}
                {!running && valid && <AnimatedBorder rounded="rounded-md" />}
                {/* Just "Analyze": the heading above already says what is being analyzed, and the
                    full sentence twice in 200px was the redundancy, not emphasis. */}
                <span className="relative">Analyze</span>
              </button>
            </div>
          </StepRow>
        </ol>

        {error && <p className="mt-3 text-[12px] text-apricot-deep leading-snug">{error}</p>}
      </form>

      {/* Adding a product without leaving the form: the catalog refreshes and the new one is
          selected, so they land back where they were with the answer filled in. */}
      <AddProductModal
        isOpen={addingProduct}
        onClose={() => setAddingProduct(false)}
        onCreated={async (product) => {
          setAddingProduct(false);
          await refetch();
          // The record from the create response, not a lookup in the pre-refetch list.
          if (product?.dbId) pickProduct(product.dbId, product.product_url || null);
        }}
      />
    </>
  );
}
