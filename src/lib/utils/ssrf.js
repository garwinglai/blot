/**
 * SSRF Protection — block requests to internal/private networks.
 * Shared by brand-kit/import and onboarding/detect-platform routes.
 */

const BLOCKED_HOSTS = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
];

const BLOCKED_PREFIXES = [
  "10.",
  "192.168.",
  "172.16.", "172.17.", "172.18.", "172.19.",
  "172.20.", "172.21.", "172.22.", "172.23.",
  "172.24.", "172.25.", "172.26.", "172.27.",
  "172.28.", "172.29.", "172.30.", "172.31.",
  "169.254.", // Link-local
  "fc00:", // IPv6 private
  "fd00:", // IPv6 private
  "fe80:", // IPv6 link-local
];

export function isBlockedUrl(url) {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    if (BLOCKED_HOSTS.includes(hostname)) return true;

    for (const prefix of BLOCKED_PREFIXES) {
      if (hostname.startsWith(prefix)) return true;
    }

    if (hostname.endsWith(".local") || hostname.endsWith(".internal")) return true;

    return false;
  } catch {
    return true; // Block on parse error
  }
}
