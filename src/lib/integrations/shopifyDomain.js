/**
 * Read whatever somebody typed into "your Shopify store address" and turn it
 * into the domain OAuth needs, or say plainly why it cannot.
 *
 * ⚠️ ONLY .myshopify.com WORKS, AND THAT IS SHOPIFY'S RULE RATHER THAN OURS. The
 * authorize URL is `https://{shop}/admin/oauth/authorize`, and Shopify serves it
 * only on the store's own myshopify address. A custom domain is the storefront:
 * it has no OAuth endpoint, so accepting one would not connect anything, it
 * would move the failure into a popup where nobody can explain it.
 *
 * ⚠️ EVERYTHING ELSE IS OURS TO ABSORB. A protocol, a `www.`, a trailing slash,
 * a path left over from a copy-paste, capitals — none of that changes which
 * store is being named, so refusing over any of it is the form being pedantic at
 * somebody who answered the question correctly. That refusal is what sent a real
 * store URL back with "Enter a valid myshopify.com URL" and no way forward.
 */

const MYSHOPIFY = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/**
 * @param {string} input whatever is in the box
 * @returns {{ domain: string } | { error: string }}
 */
export function readShopDomain(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { error: "Enter your store address." };

  let domain = raw
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/^www\./, "")
    .replace(/\.+$/, "");

  if (!domain) return { error: notShopify(raw) };

  /**
   * A bare handle is the commonest thing people type, because it is what Shopify
   * calls the store everywhere in its own admin. Complete it rather than sending
   * them back to read the placeholder more carefully.
   */
  if (!domain.includes(".")) domain = `${domain}.myshopify.com`;

  if (!MYSHOPIFY.test(domain)) return { error: notShopify(domain) };
  return { domain };
}

/**
 * ⚠️ IT NAMES WHAT THEY TYPED AND WHERE TO FIND THE RIGHT ONE. "Enter a valid
 * myshopify.com URL" told somebody looking at their own working store URL that
 * it was invalid, which reads as the form being broken. Most people have never
 * needed their myshopify address and do not know they have one.
 */
function notShopify(typed) {
  return `${typed} is not a Shopify store address. Blot needs the one ending in .myshopify.com, which you will find in your Shopify admin under Settings, then Domains.`;
}
