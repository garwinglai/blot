"use client";

import { Input } from "@/components/ui";

/**
 * The three boxes. Store address, then the two keys, in the order they were
 * copied so the paste order matches the walkthrough.
 *
 * ⚠️ THE SECRET IS A PASSWORD FIELD, AND THE REASON IS NOT THEORETICAL. The
 * likely way this gets filled in for a while is a screenshare with the founder
 * walking somebody through it, which is precisely the moment a secret in plain
 * text is broadcast and recorded. It stays masked; there is no reveal toggle,
 * because pasting is the only thing anybody needs to do here.
 */
export default function KeyFields({ values, onChange, fieldError, disabled }) {
  const set = (key) => (e) => onChange(key, e.target.value);

  return (
    <div className="space-y-4">
      {/*
        ⚠️ THE API ONLY ANSWERS ON .myshopify.com, BUT THE BOX TAKES EITHER.
        The Admin API is served on the permanent myshopify subdomain and nowhere
        else, so a custom domain genuinely cannot be used to call it. Refusing one
        outright is still the wrong move: plenty of owners know their store as
        nomohaus.com and would have to go hunting for an address they have never
        typed. The flow looks the myshopify address up instead — see the resolve
        step in ShopifyKeysFlow.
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
