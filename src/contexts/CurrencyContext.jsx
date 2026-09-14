"use client";

import { createContext, useContext, useMemo } from "react";
import { formatMoney, moneySymbol } from "@/lib/utils/money";

/**
 * The ad account currency, for the campaign UI.
 *
 * A context rather than props because most components that render Meta money
 * sit several levels down.
 *
 * ⚠️ Do not move this onto WorkspaceContext.panelData. That object is rebuilt
 * from the query string on every URL echo, so any key syncUrl does not write is
 * deleted a tick later.
 *
 * ⚠️ Defaults to USD, so useMoney() outside a provider silently renders dollars.
 */
const CurrencyContext = createContext("USD");

export function CurrencyProvider({ currency, children }) {
  const inherited = useContext(CurrencyContext);
  // ⚠️ A nullish currency inherits, it does not reset to USD. Providers nest (the
  // campaigns panel, then the campaign detail page). While the inner one is
  // loading it must not stamp "USD" over the outer value, or a EUR account
  // flashes dollars on every open.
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
