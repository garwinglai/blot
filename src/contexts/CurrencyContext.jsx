"use client";

import { createContext, useContext, useMemo } from "react";
import { formatMoney, moneySymbol } from "@/lib/utils/money";

/**
 * The ad account currency, for the campaign UI.
 *
 * Why a context rather than props: ~40 components render Meta money and most sit
 * three or four levels down. Worse, performanceLogic.js stores `format:
 * formatCurrency` as a bare function reference inside metric descriptor objects,
 * which prop-drilling cannot reach without rewriting the descriptor shape.
 *
 * ⚠️ DO NOT move this onto WorkspaceContext.panelData. That object is rebuilt
 * from the query string on every URL echo, so any key syncUrl does not write is
 * deleted a tick later (see WorkspaceContext.jsx:121-159).
 *
 * Defaults to USD so a tree with no provider — tests, storybook-ish previews,
 * the marketing pages — renders exactly as it did before currency existed.
 */
const CurrencyContext = createContext("USD");

export function CurrencyProvider({ currency, children }) {
  const inherited = useContext(CurrencyContext);
  // ⚠️ A NULLISH currency INHERITS, it does not reset to USD. Providers nest: the
  // campaigns panel supplies the selected account's currency, and the detail page
  // nests a more authoritative one from the campaign's own account. While that
  // inner one is still loading it must not stamp "USD" over the outer value, or
  // a EUR account flashes dollars on every open.
  const value = currency || inherited || "USD";
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

/**
 * Money formatting bound to the active ad account.
 *
 * @returns {{ money: (minor: number|null, opts?: object) => string,
 *             symbol: string, currency: string }}
 *   `money` takes the same options as formatMoney — `{ precision }` is
 *   "auto" | "exact" | "whole".
 */
export function useMoney() {
  const currency = useContext(CurrencyContext);
  return useMemo(
    () => ({
      currency,
      symbol: moneySymbol(currency),
      money: (minor, opts) => formatMoney(minor, currency, opts),
    }),
    [currency],
  );
}
