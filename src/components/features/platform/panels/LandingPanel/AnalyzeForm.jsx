"use client";

import { useEffect, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Input, AnimatedBorder, SelectPopover, Button } from "@/components/ui";
import { useProducts } from "@/hooks/products/useProducts";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";
import { productChoices } from "@/components/features/ads/ProductChoiceModal/productChoices";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import ProductModal from "@/components/features/home/HomeAssetsPanel/ProductModal/ProductModal";
import StepRow from "./StepRow";
import { nextPrefill } from "./prefillUrl";

/**
 * Three steps: what you sell, what you want, and the page. Only the last is required.
 *
 * The product turns the match check on, and stays optional on purpose.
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
  // The last address we filled in, so switching products can replace it. See nextPrefill.
  const [prefilled, setPrefilled] = useState("");
  const [addingProduct, setAddingProduct] = useState(false);

  /**
   * The address chat sent over, when the owner asked Blot to analyze a page and pressed the button
   * under its reply.
   *
   * ⚠️ Consumed once and cleared, or it re-fills the box every time they come back to this screen.
   * It overwrites what is there, unlike the product prefill, because it is the owner's explicit
   * instruction one click ago.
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

  // Picking a product fills in its known address, replacing an earlier product's prefill but never
  // what the owner typed. See nextPrefill.
  const pickProduct = (id, known = null) => {
    setProductId(id);
    // ⚠️ Pass `known` for a just-created product. After ProductModal saves, `products` in this
    // closure is the pre-refetch list, so the lookup finds nothing and the URL is not prefilled.
    const productUrl = known ?? products.find((p) => p.dbId === id)?.product_url;
    const next = nextPrefill({ url, prefilled, productUrl });
    if (next === null) return;
    setUrl(next);
    setPrefilled(next);
  };

  // ⚠️ `dbId` is the row id, `id` is the Shopify id. The Shopify id fails the API's UUID check,
  // which silently turns the match check off. Products without a dbId are not offered.
  const productOptions = [
    { key: "", label: "Not for a specific product" },
    ...productChoices(products.filter((p) => p.dbId)),
  ];

  // `goodFor` is the objective's own "best for" list, so the description cannot drift from the
  // options the rest of the app offers.
  //
  // "General review" is the absence of an objective, not another one. It posts no objective, so
  // buildPageAnalysisBrief omits the conversion-action line and judges the page on its own terms.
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
              <Button type="submit" size="md" disabled={!valid || running} className="relative shrink-0">
                {/* Only while it can actually be pressed: a shimmer on a dead button reads as broken. */}
                {!running && valid && <AnimatedBorder rounded="rounded-md" />}
                <span className="relative">Analyze</span>
              </Button>
            </div>
          </StepRow>
        </ol>

        {error && <p className="mt-3 text-[12px] text-apricot-deep leading-snug">{error}</p>}
      </form>

      {/* Adding a product without leaving the form: the catalog refreshes and the new one is
          selected, so they land back where they were with the answer filled in. */}
      <ProductModal
        isOpen={addingProduct}
        onClose={() => setAddingProduct(false)}
        onSaved={async (product) => {
          setAddingProduct(false);
          await refetch();
          // The record from the create response, not a lookup in the pre-refetch list.
          if (product?.dbId) pickProduct(product.dbId, product.product_url || null);
        }}
      />
    </>
  );
}
