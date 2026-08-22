/**
 * How an account was created.
 *
 * `app_metadata.provider` is the provider from the ORIGINAL signup — it is set
 * once and does not change on later sign-ins, which is what makes it a signup
 * method rather than a login method. Verified against auth.identities: on the
 * one account with two, the email identity predates the google one and provider
 * still reads "email".
 *
 * `providers` accumulates everything since, so an account that signed up one way
 * and linked another is not misreported as single-method.
 *
 * Not distinguishable here: password vs magic link. Both are the `email`
 * provider and only `encrypted_password` separates them, which the admin API
 * never exposes.
 */

const LABELS = {
  google: "Google",
  email: "Email",
  apple: "Apple",
  facebook: "Facebook",
  github: "GitHub",
  azure: "Microsoft",
};

export function providerLabel(provider) {
  if (!provider || typeof provider !== "string") return null;
  return LABELS[provider] || provider.charAt(0).toUpperCase() + provider.slice(1);
}

export function describeSignup({ provider, providers } = {}) {
  const signedUpWith = providerLabel(provider);
  if (!signedUpWith) return { signedUpWith: null, alsoLinked: null };

  const rest = (Array.isArray(providers) ? providers : [])
    .filter((p) => p && p !== provider)
    .map(providerLabel)
    .filter(Boolean);

  return { signedUpWith, alsoLinked: rest.length ? rest.join(", ") : null };
}
