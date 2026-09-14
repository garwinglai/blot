"use client";

import { Input } from "@/components/ui";

/**
 * The three boxes. Store address, then the two keys, in the order they were
 * copied so the paste order matches the walkthrough.
 *
 * ⚠️ The secret is a password field with no reveal toggle, because this is often
 * filled in over a screenshare where plain text would be recorded. Pasting is
 * all anyone needs to do here.
 */
export default function KeyFields({ values, onChange, fieldError, disabled }) {
  const set = (key) => (e) => onChange(key, e.target.value);

  return (
    <div className="space-y-4">
      {/*
        The Admin API only answers on the .myshopify.com subdomain, but the box
        takes a custom domain too, since many owners never typed their myshopify
        address. ShopifyKeysFlow resolves it on submit.
      */}
      <div>
        <Input
          label="Store address"
          value={values.shop}
          onChange={set("shop")}
          placeholder="yourstore.myshopify.com"
          error={fieldError === "shop" ? " " : undefined}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
        />
        <p className="mt-1 text-xs text-slate">Your .myshopify.com address, or your normal store URL.</p>
      </div>
      <Input
        label="Client ID"
        value={values.clientId}
        onChange={set("clientId")}
        placeholder="Paste from Shopify"
        error={fieldError === "clientId" ? " " : undefined}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        className="font-mono text-xs"
      />
      <Input
        label="Client secret"
        type="password"
        value={values.clientSecret}
        onChange={set("clientSecret")}
        placeholder="Paste from Shopify"
        error={fieldError === "clientSecret" ? " " : undefined}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        className="font-mono text-xs"
      />
    </div>
  );
}
