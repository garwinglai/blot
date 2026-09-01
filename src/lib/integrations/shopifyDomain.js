/**
 * Read whatever somebody typed into the store box and decide what it is.
 *
 * ⚠️ ONE BOX ASKS ONE QUESTION, AND THIS IS WHY IT CAN. There used to be two: a
 * website box, and then a second .myshopify.com box that appeared when the first
 * one failed. People do not hold that distinction in their heads — they typed
 * allbirds.com into the second box and were told allbirds.com was not a Shopify
 * store address, beneath a leftover complaint about the address they tried
 * before. Sorting the input out here means the box takes anything and the flow
 * decides what to do with it.
 *
 * ⚠️ ONLY .myshopify.com CAN CONNECT, AND THAT IS SHOPIFY'S RULE. The authorize
 * URL is `https://{shop}/admin/oauth/authorize` and Shopify serves it nowhere
 * else. A custom domain is the storefront, so it has to be looked up rather than
 * used — which is exactly the difference between the two answers below.
 *
 * @param {string} input
 * @returns {{ domain: string } | { website: string } | { error: string }}
 *   `domain` connects immediately. `website` needs looking up. `error` is unusable.
 */

const MYSHOPIFY = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const STORE_HANDLE = /^[a-z0-9][a-z0-9-]*$/;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export function readShopDomain(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { error: "Enter your website address." };

  // Protocol, www., a path left over from a copy-paste, capitals: none of it
  // changes which store is being named, so none of it is worth refusing over.
  const host = raw
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/^www\./, "")
    .replace(/\.+$/, "");

  if (!host) return { error: "That does not look like a web address." };

  /**
   * A bare word is the store handle — what Shopify calls the store throughout its
   * own admin, and the half of the myshopify address anybody would remember.
   */
  if (!host.includes(".")) {
    return STORE_HANDLE.test(host)
      ? { domain: `${host}.myshopify.com` }
      : { error: "That does not look like a web address." };
  }

  if (MYSHOPIFY.test(host)) return { domain: host };
  if (HOSTNAME.test(host)) return { website: host };
  return { error: "That does not look like a web address." };
}
